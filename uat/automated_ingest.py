"""Workspace schedules share the live import runner and its exclusion checks."""
import os
import uuid
from collections import Counter
from pathlib import Path

import psycopg


def run_due(home,control):
    from manual_ingest import catalog,execute,read_config,failure_reason,completion
    if (control/"manual-request").exists():return
    with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as db:
        # The service holds the same host lock as manual ingest. A leftover job
        # belongs to an interrupted invocation, never a still-running worker.
        with db.transaction():
            db.execute("DELETE FROM worker_chat_requests WHERE request_id IN (SELECT job FROM ingest_schedules WHERE job IS NOT NULL)")
            db.execute("UPDATE ingest_schedules SET job=NULL,status='Interrupted' WHERE job IS NOT NULL")
            row=db.execute("""SELECT account,selection,revision FROM ingest_schedules WHERE enabled AND next_run<=now()
                AND (SELECT phase='active' FROM live_ingest_gate WHERE id) ORDER BY next_run,account LIMIT 1 FOR UPDATE""").fetchone()
            if not row:return
            account,settings,revision=row
            job=str(uuid.uuid4())
            db.execute("UPDATE ingest_schedules SET last_run=now(),next_run=now()+minutes*interval '1 minute',status='Running',job=%s WHERE account=%s",(job,account))
        try:
            # A chat-only schedule must not contact unrelated trackers or databases.
            kinds=set(settings["groups"])|{s["kind"] for s in settings["sources"]}
            config=read_config().copy()
            config["mlflowTrackers"]=[t for t in config.get("mlflowTrackers",[]) if t["account"]==account and "mlflow-experiment" in kinds]
            config["syncSources"]={k:v for k,v in config.get("syncSources",{}).items() if v["account"]==account and kinds & {"mongo-states","mlflow-experiment"}}
            sources=catalog(db,config,home,Path(os.environ["CORTEX_CORPUS"]),workspace=account,kinds=kinds,all_chats=settings["allChats"])
            if db.execute("""SELECT FROM ingest_schedules WHERE account=%s AND enabled AND revision=%s
                    AND (SELECT phase='active' FROM live_ingest_gate WHERE id)""",(account,revision)).fetchone() is None:
                db.execute("UPDATE ingest_schedules SET job=NULL,status='Settings changed or live imports paused' WHERE account=%s AND job=%s",(account,job))
                return
            selected={s["id"]:s for s in settings["sources"]}
            choices=[]
            for ident,(source,_) in sources.items():
                if source["account"]!=account or source["kind"].startswith("folder-"):continue
                all_items=source["kind"] in settings["groups"] or (settings["allChats"] and "chats" in source)
                if not all_items and ident not in selected:continue
                entry={} if all_items else selected[ident]
                choices.append(dict(entry,id=ident,filter=entry.get("filter",""),enableOnce=True))
            # Keep one outstanding request per folder when a workstation is offline.
            folders=[s[6:] for s in selected if s.startswith("watch:")]
            kinds=[k[8:] for k in settings["groups"] if k.startswith("watched-")]
            if settings["allChats"]:kinds+=["chatgpt-export","claude-export"]
            queued=db.execute("""UPDATE watched_folders SET scheduled_scan=coalesce(scheduled_scan,gen_random_uuid())
                WHERE account=%s AND enabled AND (kind=ANY(%s) OR id::text=ANY(%s))
                AND EXISTS(SELECT FROM ingest_schedules WHERE account=%s AND enabled AND revision=%s)
                RETURNING id""",(account,kinds,folders,account,revision)).fetchall()
            outcomes=[]
            if choices:
                execute(dict(id=job,destination="live",name="",sources=choices,scheduled=True),sources,db,home,
                        lambda phase,detail="":print(f"{account}: {phase} {detail}",flush=True),outcomes)
            missing=set(selected)-set(sources)-{"watch:"+str(r[0]) for r in queued}
            outcomes.extend(dict(state="deferred",item=k,reason="Source unavailable") for k in missing)
            counts=Counter(r["state"] for r in outcomes)
            summary=", ".join(f"{n} {k}" for k,n in counts.items())
            if queued:summary+=(", " if summary else "")+f"{len(queued)} workstation folders requested"
            issue=next((r.get("reason") for r in outcomes if r["state"] in ("failed","deferred") and r.get("reason")),"")
            status=" · ".join(filter(None,[completion(outcomes),summary or "No matching sources",issue]))
        except Exception as exc:
            status="Failed · "+failure_reason(exc)
        print(f"{account}: {status}",flush=True)
        db.execute("""UPDATE ingest_schedules SET status=%s,job=NULL,
            next_run=CASE WHEN revision=%s AND enabled THEN now()+minutes*interval '1 minute' ELSE next_run END
            WHERE account=%s AND job=%s""",(status,revision,account,job))
