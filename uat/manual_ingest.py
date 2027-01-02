"""Host-side execution for explicit manual requests from the Cortex UI."""
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg
from psycopg import sql
import yaml

release = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(release / "deploy"))
from runtime_config import read_config
from source_sync import researcher_owned
from personal_drive import capture_selected, publish_originals


def save(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value), encoding="utf8")
    tmp.chmod(0o644)
    for attempt in range(10):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if os.name!="nt" or attempt==9:raise
            time.sleep(.05*(attempt+1))


def catalog(db, config, home, corpus, *, workspace=None, kinds=None, all_chats=False):
    sources = {}
    def add(kind, key, label, account, data, filter="", unavailable="", opt_in=False):
        ident = hashlib.sha256(json.dumps([kind,key], sort_keys=True).encode()).hexdigest()
        sources[ident] = (dict(id=ident, kind=kind, label=label, account=account, filter=filter, unavailable=unavailable, optIn=opt_in), data)
        if kind.startswith("folder-"):sources[ident][0]["scheduleId"]="watch:"+str(key[1])
    app = yaml.safe_load((Path(os.environ["CORTEX_CONFIG"]).parent/"app.yaml").read_text())["services"]["worker"]
    device = app["environment"]["CORTEX_WORKER_ID"]
    mounts = {}
    for volume in app["volumes"]:
        if isinstance(volume,str):
            host, target, *_ = volume.split(":")
            mounts[target] = home/host
    def hostpath(path):
        for target in sorted(mounts,key=len,reverse=True):
            if Path(path).is_relative_to(target):
                return mounts[target]/Path(path).relative_to(target)
        return None
    configured=set()
    for worker, conf in config.get("workers",{}).items():
        for feed in conf.get("feeds",[]):
            if feed["root"].startswith("/absolute/path/to/"):continue
            configured.add((worker,feed["account"],feed["kind"]))
            root = hostpath(feed["root"]) if worker==device else None
            add(feed["kind"],[worker,feed],worker+" · "+feed["root"],feed["account"],(worker,root,feed),
                "Exact project", "" if root and root.is_dir() else "Runs on its enrolled worker")
    for worker,ac,kind in db.execute("SELECT device,account,kind FROM feeds ORDER BY device,account,kind"):
        if (worker,ac,kind) not in configured and worker!="ingest-worker":
            add(kind,[worker,ac,kind],"Reported by "+worker,ac,None,unavailable="Runs on its enrolled worker")
    grants=config.get("workerGrants",{})
    account=os.environ["CORTEX_CORPUS_ACCOUNT"]
    owner=next((k for k,v in grants.items() if account in v["accounts"]),None)
    libraries=db.execute("SELECT device,account,chats,seen FROM worker_chat_libraries ORDER BY device,account").fetchall()
    enrollments=set(db.execute("SELECT device,account FROM agent_enrollments"))
    for device_id,ac,chats,seen in libraries:
        if ac not in grants.get(device_id,{}).get("accounts",[]) and (device_id,ac) not in enrollments:continue
        add("worker-codex",[device_id,ac],"Codex library on "+device_id,ac,(device_id,),unavailable="" if chats else "No conversations reported")
        next(reversed(sources.values()))[0].update(chats=chats,count=len(chats),detail=f"Windows agent · Last seen {seen:%Y-%m-%d %H:%M %Z}")
    if (mount:=config.get("localCodex",{}).get("mountPath")) and not any(d==owner and ac==account for d,ac,_,_ in libraries):
        root=Path(mount)
        available=any((root/d).is_dir() for d in ("sessions","archived_sessions"))
        feed=dict(kind="codex-local",account=account,sessionLibrary=True,includeCompressed=True)
        if available:
            add("codex-local",str(root),"Local Codex chats",account,(owner,root,feed),
                unavailable="" if owner else "Workspace has no worker grant")
    labels={(t["account"],t["tracking_uri"]):t["label"] for t in config.get("mlflowTrackers",[])}
    for ac,login,repos in db.execute("SELECT account,login,repositories FROM github_connections ORDER BY account"):
        for repo in repos:
            add("github-repo",[ac,repo["id"]],repo["name"],ac,repo["id"],opt_in=True)
            visibility="Private" if repo["private"] else "Public"
            next(reversed(sources.values()))[0]["detail"]=f'{visibility} · {repo["branch"]} · GitHub user {login} · Workspace {ac}'
    trackers={key:{} for key in labels}
    for name,source in config.get("syncSources",{}).items():
        trackers.setdefault((source["account"],source["tracking_uri"]),{})[str(source["experiment_id"])]=source
        if source.get("collection") and not researcher_owned(config, source) and (kinds is None or "mongo-states" in kinds):
            try:
                from pymongo import MongoClient
                with MongoClient(os.environ[source.get("mongo_uri_env","CORTEX_NURESA_MONGO_URI")],serverSelectionTimeoutMS=5000) as mongo:
                    found=mongo[source["mongo_db"]].list_collection_names(filter={"name":source["collection"]})
                if source["collection"] not in found:continue
                reason=""
            except Exception:
                reason="Could not verify the configured MongoDB collection"
            add("mongo-states",[name,"mongo-states"],source["mongo_db"]+"."+source["collection"],source["account"],source,
                unavailable=reason,opt_in=source.get("enabled") is not True)
    for (ac,uri),enrolled in trackers.items():
        if kinds is not None and "mlflow-experiment" not in kinds:continue
        origin=urlsplit(uri).hostname or ac
        if urlsplit(uri).port:origin+=":"+str(urlsplit(uri).port)
        origin=labels.get((ac,uri),origin)
        try:
            from mlflow import MlflowClient
            from mlflow_mongo import paged
            client=MlflowClient(tracking_uri=uri)
            experiments=list(paged(lambda token:client.search_experiments(max_results=100,page_token=token)))
        except Exception:
            reason="Check DATABRICKS_HOST and DATABRICKS_TOKEN in the ingest host's Cortex .env and refresh." if uri=="databricks" else "Check the tracking server and refresh."
            add("mlflow-experiment",[ac,uri],origin,ac,None,unavailable="Could not list experiments. "+reason)
            continue
        if not experiments:
            add("mlflow-experiment",[ac,uri],"MLflow on "+origin,ac,None,unavailable="No active experiments")
        for exp in sorted(experiments,key=lambda e:e.name.casefold()):
            eid=str(exp.experiment_id)
            source=enrolled.get(eid) or dict(account=ac,project=f"mlflow-{hashlib.sha256(uri.encode()).hexdigest()[:12]}-{eid}",
                tracking_uri=uri,experiment_id=eid,experiment_name=exp.name)
            add("mlflow-experiment",[ac,uri,eid],exp.name,ac,source,opt_in=True)
            next(reversed(sources.values()))[0]["detail"]=f"{origin} · Experiment {eid} · Runs and metric history"
    personal=config.get("personalDrive",{})
    owner=personal.get("owner","")
    if owner:
        mount=Path(personal.get("mountPath","/mnt/cortex-w11-my-drive"))
        try:
            with os.scandir(mount) as entries:
                available=next(entries,None) is not None
        except OSError:
            available=False
        add("w11-drive",owner,owner+" · W11 My Drive",account,(mount,owner),
            unavailable="" if available else "W11 Drive mount offline")
    for ac,kind,count in db.execute("SELECT account,kind,count(*) FROM documents WHERE import_enabled AND kind IN ('pdf','website') GROUP BY account,kind ORDER BY account,kind"):
        add("saved-"+kind,[ac,kind],"Archived PDFs and papers" if kind=="pdf" else "Captured web pages",ac,kind,"Title contains")
        next(reversed(sources.values()))[0]["count"]=count
        next(reversed(sources.values()))[0]["detail"]="Includes saved "+("PDF originals" if kind=="pdf" else "page text")+" matching the title filter."
    for ac,folder,title,connected in db.execute("SELECT account,folder,title,credential IS NOT NULL FROM drive_connections"):
        add("drive-api",[ac,folder],title,ac,folder,unavailable="" if connected else "Reconnect Google Drive")
    for fid,dev,ac,kind,folder,enabled,origin in db.execute("SELECT id,device,account,kind,folder,enabled,origin FROM watched_folders"):
        if kind=="files":continue  # Uploaded continuously by the enrolled workstation.
        inbox=config.get("workers",{}).get(dev,{}).get("inboxRoot","/mnt/cortex-inbox")
        root=hostpath(inbox) if dev==device else None
        reason="Folder disabled" if not enabled else "" if root and (root/folder).is_dir() else "Runs on its enrolled worker"
        add("folder-"+kind,[dev,str(fid)],folder,ac,(dev,root,folder,str(fid),origin),"" if kind=="markdown" else "Exact project",reason)
    for meta,data in sources.values():
        if data is None or (workspace and (meta["account"]!=workspace or meta["kind"].startswith("folder-") or (kinds is not None and not all_chats and meta["kind"] not in kinds))):continue
        kind=meta["kind"].removeprefix("folder-")
        if kind in ("codex-local","chatgpt-export","claude-export") and not meta["unavailable"]:
            if meta["kind"].startswith("folder-"):
                _,inbox,folder,_,_=data
                root=inbox/folder
                feed={"kind":kind}
            else:_,root,feed=data
            meta["detail"]=f'{data[0]} · {root} · Account {meta["account"]}'
            try:
                if root.resolve()!=root or not root.is_dir():raise ValueError("Source folder unavailable")
                image=os.getenv("WORKER_IMAGE")
                command=["docker","run","--rm","-i","--network","none","--entrypoint","node","-v",str(root)+":/chosen:ro",image,"src/ingestion/list-chats.mjs"] if image else ["node",str(release/"src/ingestion/list-chats.mjs")]
                proc=subprocess.run(command,input=json.dumps(feed|{"root":"/chosen" if image else str(root)}),
                                    text=True,capture_output=True,check=True)
                meta["chats"]=json.loads(proc.stdout)
                meta["count"]=len(meta["chats"])
                if not meta["count"]:meta["unavailable"]="No chats found in "+str(root)
            except (OSError,ValueError,subprocess.CalledProcessError):
                meta["unavailable"]="Chat source could not be read"
        if meta["kind"]=="mongo-states":
            meta["detail"]=f'Published research states for {data["project"]} · Account {meta["account"]}'
    return sources


def execute(job, sources, live, home, status, outcomes=None, progress=None, stopping=lambda:False):
    destination=job["destination"]
    name=job["name"]
    if destination not in ("live","new") or (destination=="new" and not re.fullmatch(r"ingest_[a-z0-9_]{1,56}",name)) or (destination=="live" and name):
        raise ValueError("Invalid destination")
    if outcomes is None:outcomes=[]
    outcomes.extend(job.get("initialOutcomes",[]))
    def record(state,item,reason="",key=None):
        outcomes.append(dict(state=state,item=item,reason=reason,sourceId=ident,source=sources[ident][0]["label"] if ident in sources else ident,key=key))
    selected=[]
    seen=set()
    for choice in job["sources"]:
        if stopping():
            job["stopped"]=True
            return
        ident=choice["id"]; scope=choice["filter"]
        if ident not in sources:
            record("skipped",ident,"Source disappeared from inventory")
            continue
        meta,data=sources[ident]
        meta=meta|{"id":ident,"retryKeys":choice.get("retryKeys"),"wholeDrive":job.get("scheduled") and meta["kind"]=="w11-drive" and "folders" not in choice}
        if meta["unavailable"]:
            record("deferred",meta["label"],meta["unavailable"])
            continue
        if (meta["optIn"] and choice.get("enableOnce") is not True) or ident in seen or not isinstance(scope,str) or len(scope)>512 or (scope and not meta["filter"]):
            raise ValueError("Invalid or unavailable source")
        if meta["kind"]=="w11-drive":
            data=(*data,choice.get("folders",["."] if job.get("scheduled") else None))
        if "chats" in meta:
            eligible={c["id"] for c in meta["chats"] if not scope or c["project"]==scope}
            chosen=choice.get("chatIds",sorted(eligible))
            if meta["retryKeys"] is not None:
                allowed=set(meta["retryKeys"])
                chosen=[cid for cid in chosen if cid in allowed]
            for cid in chosen:
                if cid not in eligible:record("skipped",cid,"No longer in the selected inventory")
            chosen=[cid for cid in chosen if cid in eligible]
            if not chosen:continue
            meta=meta|{"chatIds":chosen}
        elif "chatIds" in choice:raise ValueError("Unexpected chat selection")
        seen.add(ident);selected.append((meta,data,scope))
    if not selected and not outcomes:raise ValueError("Select a source")
    work=[]
    for meta,data,scope in selected:
        if meta["kind"]=="mlflow-experiment":meta=meta|{"datasets":{"mlflow-runs","mlflow-metrics"}}
        if meta["kind"]=="mongo-states":meta=meta|{"datasets":{"mongo-states"}}
        work.append((meta,data,scope))
    checks=[]
    skipped=[]
    def check(meta,data,scope):
        kind=meta["kind"]
        status("Checking source",meta["label"])
        if "chatIds" in meta:
            if not name:
                chosen=set(meta["chatIds"])
                library=[c for c in meta["chats"] if c["id"] in chosen]
                excluded=dict(live.execute("SELECT * FROM live_chat_skips(%s,%s::jsonb)",(meta["account"],json.dumps(library))))
                for cid,reason in excluded.items():
                    skipped.append(cid)
                    record("skipped",cid,reason)
                    print(f"Skipping {cid}: {reason}.",flush=True)
                meta["chatIds"]=[cid for cid in meta["chatIds"] if cid not in excluded]
            amount=f'{len(meta["chatIds"])} chats'
        elif kind=="mounted-drive":
            root,manifest=data
            items=[i for i in manifest["items"] if not scope or i["path"]==scope or i["path"].startswith(scope.rstrip("/")+"/")]
            if not items:return "No matching Drive items"
            for item in items:
                if meta["retryKeys"] is not None and item["path"] not in meta["retryKeys"]:continue
                try:verify_blob(root,item)
                except (OSError,ValueError) as exc:
                    record("failed",item["path"],str(exc),item["path"])
                    meta.setdefault("invalid",set()).add(item["path"])
            amount=f"{len(items)} items"
        elif kind.startswith("saved-"):
            count=live.execute("SELECT count(*) FROM documents WHERE account=%s AND kind=%s AND import_enabled AND strpos(lower(title),lower(%s))>0",(meta["account"],data,scope)).fetchone()[0]
            if not count:return "No matching saved documents"
            if job.get("verifyOnly"):outcomes.extend(server("node","src/ingestion/manual-documents.mjs",meta["account"],data,scope,"--check",env={"CORTEX_TARGET_DSN":os.environ["DATABASE_URL"]}) or [])
            amount=f"{count} documents"
        elif kind=="w11-drive":
            mount,owner,folders=data
            amount=f"{len(folders)} selected folders"
            if job.get("verifyOnly"):
                with tempfile.TemporaryDirectory(dir=home) as tmp:
                    manifest=capture_selected(mount,owner,folders,Path(tmp),lambda path,exc:record("failed",path,failure_reason(exc)))
                amount=f'{len(manifest["items"])} checked entries'
        elif kind.startswith(("mongo-","mlflow-")):
            if "mongo-states" in meta["datasets"]:
                from pymongo import MongoClient
                uri=os.getenv(data.get("mongo_uri_env","CORTEX_NURESA_MONGO_URI"))
                if not uri:raise ValueError("MongoDB credentials unavailable")
                with MongoClient(uri,serverSelectionTimeoutMS=5000) as client:
                    client[data["mongo_db"]][data["collection"]].find_one({},{"_id":1})
            if meta["datasets"] & {"mlflow-runs","mlflow-metrics"}:
                from mlflow import MlflowClient
                MlflowClient(tracking_uri=data["tracking_uri"]).get_experiment(data["experiment_id"])
            amount="connected"
        elif kind=="github-repo":
            server("node","src/ingestion/manual-github.mjs",meta["account"],data,"--check",env={})
            amount="Repository and default branch verified"
        elif kind=="drive-api":
            server("node","src/ingestion/manual-drive.mjs",meta["account"],data,"--check",env={})
            amount="folder access verified"
        elif kind=="folder-markdown":
            device,inbox,folder,fid,_=data
            if job.get("verifyOnly"):
                outcomes.extend(json.loads(subprocess.check_output(["node",str(release/"src/ingestion/manual-markdown.mjs"),device,meta["account"],str(inbox),folder,fid,"--check"])))
            amount="folder scanned"
        else:raise ValueError("Unsupported source: "+kind)
        checks.append(meta["label"]+" · "+amount)
    ready=[]
    for meta,data,scope in work:
        if stopping():
            job["stopped"]=True
            return
        ident=meta["id"]
        try:
            reason=check(meta,data,scope)
            if reason:
                for item in meta["retryKeys"] or [meta["label"]]:record("skipped",item,reason)
            elif meta.get("chatIds",True):ready.append((meta,data,scope))
        except Exception as exc:record("failed",meta["label"],failure_reason(exc))
    work=sorted(ready,key=lambda item:item[0]["kind"]=="worker-codex")
    existing=bool(name and job.get("reuse"))
    if name and work and not existing:
        provision=os.getenv("CORTEX_PROVISION_DSN")
        if not provision:raise ValueError("New databases require CORTEX_PROVISION_DSN in the checkout .env")
        with psycopg.connect(provision,connect_timeout=10) as admin:
            if not admin.execute("SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname=current_user").fetchone()[0]:
                raise ValueError("Provisioning role cannot create databases")
    work=[item for item in work if item[0].get("chatIds",True)]
    summary=(f"{len(skipped)} chat(s) skipped by live import rules: "+", ".join(skipped[:3])+(" …" if len(skipped)>3 else "")) if skipped else ""
    if summary:checks.append(summary)
    if job.get("verifyOnly"):
        status("Checks completed","; ".join(checks))
        return
    if not work:return ("Nothing to import. "+summary).strip()
    dsn=os.environ["DATABASE_URL"]
    key=secrets.token_hex(32)
    created=False
    acquired=None
    try:
        if existing:
            acquired=live.execute("""UPDATE ingest_runs SET status='loading',writer_hash=%s,manual_request=manual_request||jsonb_build_object('retryOwner',%s::text,'resumeStarted',statement_timestamp())
                WHERE name=%s AND status='ready' AND manual_request->>'id'=%s RETURNING name""",
                (hashlib.sha256(key.encode()).hexdigest(),job["id"],name,job["rootId"])).fetchone()
            if not acquired:raise ValueError("Original ingest database is unavailable")
            dsn=urlunsplit(urlsplit(dsn)._replace(path="/"+name))
        elif name:
            provision=os.environ["CORTEX_PROVISION_DSN"]
            owner=live.execute("SELECT current_user").fetchone()[0]
            if live.execute("SELECT 1 FROM pg_database WHERE datname=%s UNION ALL SELECT 1 FROM ingest_runs WHERE name=%s",(name,name)).fetchone():
                raise ValueError("Database name already in use")
            recipe=job|{"selected":[{"label":m["label"],"account":m["account"],"kind":m["kind"],"filter":f} for m,_,f in selected]}
            live.execute("INSERT INTO ingest_runs(name,release,account,status,corpus_hash,writer_hash,manual_request) VALUES(%s,%s,%s,'loading',%s,%s,%s::jsonb)",
                         (name,release.name,selected[0][0]["account"],hashlib.sha256(json.dumps(job["sources"]).encode()).hexdigest(),hashlib.sha256(key.encode()).hexdigest(),json.dumps(recipe)))
            try:
                with psycopg.connect(provision,autocommit=True) as admin:
                    admin.execute(sql.SQL("CREATE DATABASE {} OWNER {} TEMPLATE template0").format(sql.Identifier(name),sql.Identifier(owner)))
            except Exception:
                live.execute("DELETE FROM ingest_runs WHERE name=%s AND manual_request->>'id'=%s",(name,job["id"]))
                raise
            created=True
            job["hasDestination"]=True
            job["rootId"]=job["id"]
            dsn=urlunsplit(urlsplit(dsn)._replace(path="/"+name))
            with psycopg.connect(provision,dbname=name,autocommit=True) as admin:admin.execute("CREATE EXTENSION vector")
            server("node","src/migrate.mjs",env={"DATABASE_URL":dsn})
            with psycopg.connect(dsn) as db:db.execute((release/"deploy/passage-embeddings.sql").read_text())
        with psycopg.connect(dsn,autocommit=True) as target:
            completed=sum(r["state"]=="imported" for r in outcomes)
            if job.get("resumeChats"):
                recipe=live.execute("SELECT manual_request FROM ingest_runs WHERE name=%s",(name,)).fetchone()[0]
                ids=recipe["sources"][0]["chatIds"]
                completed=target.execute("SELECT count(*) FROM chats WHERE account=%s AND id=ANY(%s) AND imported IS NOT NULL AND NOT erased AND NOT replay_pending",(work[0][0]["account"],ids)).fetchone()[0] if work else 0
            processed=len(outcomes)+(completed if job.get("resumeChats") else 0)
            accounts=sorted({m["account"] for m,_,_ in selected})
            for pos,(meta,data,scope) in enumerate(work):
                if stopping():
                    job["stopped"]=True
                    for rest,_,_ in work[pos:]:
                        outcomes.append(dict(state="skipped",item=rest["label"],reason="Stopped by user"))
                    break
                ident=meta["id"]
                if job.get("resumeChats"):
                    if meta["kind"]!="worker-codex":raise ValueError("Unexpected resume source")
                    finished={r[0] for r in target.execute("SELECT id FROM chats WHERE account=%s AND id=ANY(%s) AND imported IS NOT NULL AND NOT erased AND NOT replay_pending",(meta["account"],meta["chatIds"]))}
                    meta=meta|{"chatIds":[cid for cid in meta["chatIds"] if cid not in finished]}
                    if not meta["chatIds"]:continue
                remaining=[meta]+[m for m,_,_ in work[pos+1:]]
                total=processed+sum(len(m["chatIds"]) for m in remaining) if all("chatIds" in m for m in remaining) else None
                if job.get("resumeChats"):total=len(set(ids))
                def publish(n=0,reported=0):
                    if progress:progress(accounts,completed+n,total,processed+max(n,reported),"Importing")
                publish()
                before=len(outcomes)
                status("Waiting for Windows agent" if meta["kind"]=="worker-codex" else "Importing",meta["label"])
                try:
                    result=import_one(target,meta|{"requestId":job["id"],"reportProgress":status,"publishCount":publish,"stopping":stopping},data,scope,home,name,key,dsn)
                    if isinstance(result,list):
                        for r in result:
                            outcomes.append(r|{"source":meta["label"],"sourceId":ident,"key":r.get("key",r["item"])})
                        if meta["retryKeys"]:
                            found={r.get("key",r["item"]) for r in result}
                            for missing in set(meta["retryKeys"])-found:
                                if not (missing.endswith("/") and any(k.startswith(missing) for k in found)):record("skipped",missing,"Item no longer in scope",missing)
                    elif isinstance(result,int):
                        completed+=result
                        processed+=result
                        record("imported",meta["label"])
                        before=len(outcomes)
                    else:record("imported",meta["label"])
                except TimeoutError:
                    for item in meta.get("chatIds",[meta["label"]]):
                        record("deferred",item,meta["label"]+" did not respond before the deadline",item)
                except Exception as exc:
                    target.execute("SELECT 1")
                    record("failed",meta["label"],failure_reason(exc))
                completed+=sum(r["state"]=="imported" for r in outcomes[before:])
                processed+=len(outcomes)-before
                if stopping():job["stopped"]=True
            if progress:progress(accounts,completed,len(set(ids)) if job.get("resumeChats") else processed,processed,"Indexing")
        status("Indexing",name or "Live database")
        outcomes[:]=[r for r in outcomes if not r.get("index")]
        run_indexes(dsn,name,outcomes)
        if created:live.execute("UPDATE ingest_runs SET status='ready',finished=now(),writer_hash=NULL WHERE name=%s",(name,))
    except BaseException:
        if created:live.execute("UPDATE ingest_runs SET status='failed',finished=now(),writer_hash=NULL WHERE name=%s",(name,))
        raise
    finally:
        if acquired:
            live.execute("UPDATE ingest_runs SET status='ready',writer_hash=NULL WHERE name=%s AND manual_request->>'retryOwner'=%s",(name,job["id"]))
    return " · ".join(filter(None,[f'{len(job["sources"])} source selections processed',summary]))


def failure_reason(exc):
    if isinstance(exc,subprocess.CalledProcessError):return "Importer exited with code "+str(exc.returncode)
    return str(exc) if isinstance(exc,(ValueError,FileNotFoundError)) else type(exc).__name__


def verify_blob(root,item):
    digest=item.get("sha256")
    if not digest:return
    if not re.fullmatch("[0-9a-f]{64}",digest):raise ValueError("Invalid Drive blob ID")
    with (root/"blobs"/digest).open("rb") as stream:
        checksum=hashlib.sha256()
        while chunk:=stream.read(1024*1024):checksum.update(chunk)
        if checksum.hexdigest()!=digest:raise ValueError("Drive original failed checksum")


def run_indexes(dsn,name,outcomes):
    env={"DATABASE_URL":dsn,"CORTEX_EMBED_REVISION":os.environ.get("CORTEX_EMBED_REVISION","")}
    if name:env["CORTEX_HINDSIGHT_BANK"]=name
    for label,args in (("Hindsight",("src/hindsight.mjs","--wait")),("Passage index",("deploy/run-passage-index.mjs",))):
        try:server("node",*args,env=env)
        except Exception as exc:outcomes.append(dict(state="deferred",item=label,reason=failure_reason(exc),index=True))


def server(*args,env):
    env=dict(env)
    items=env.pop("CORTEX_RETRY_ITEMS",None)
    if items is not None:env["CORTEX_RETRY_STDIN"]="1"
    flags=(["-i"] if items is not None else [])+[part for key in env for part in ("-e",key)]
    report=args[1] in ("src/ingestion/manual-documents.mjs","src/ingestion/manual-github.mjs","src/ingestion/manual-drive.mjs")
    completed=subprocess.run(["docker","exec",*flags,"cortex-server-1",*args],env=os.environ|env,check=True,
                             stdout=subprocess.PIPE if report else None,text=True,input=items)
    if report and completed.stdout.strip():
        value=json.loads(completed.stdout)
        return value if isinstance(value,list) else value.get("outcomes")


AGENT_WAIT_SECONDS=300


def import_one(db,meta,data,scope,home,name,key,dsn):
    kind=meta["kind"];account=meta["account"]
    keys=meta.get("retryKeys")
    env={"CORTEX_TARGET_DSN":dsn}
    stopping=meta.get("stopping",lambda:False)
    if not name and meta.get("requestId"):env["CORTEX_MANUAL_REQUEST"]=meta["requestId"]
    if keys is not None:env["CORTEX_RETRY_ITEMS"]=json.dumps(keys)
    if kind=="worker-codex":
        ident=str(uuid.uuid4())
        with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as control:
            control.execute("INSERT INTO worker_chat_requests(id,request_id,device,account,database_name,chat_ids,writer_key) VALUES(%s,%s,%s,%s,%s,%s::jsonb,%s)",(ident,meta["requestId"],data[0],account,name,json.dumps(meta["chatIds"]),key if name else ""))
            try:
                ids=meta["chatIds"]
                marker=None
                deadline=time.monotonic()+AGENT_WAIT_SECONDS
                while True:
                    outcome,stamp,done=control.execute("SELECT outcome,progress_at,(SELECT count(*) FROM jsonb_object_keys(receipts)) FROM worker_chat_requests WHERE id=%s",(ident,)).fetchone()
                    if outcome=="completed":return [dict(state="imported",item=cid) for cid in ids]
                    if outcome and outcome.startswith("["):return json.loads(outcome)
                    if outcome:raise ValueError(outcome)
                    # Older agents send only a final receipt. Their committed chat timestamps
                    # still distinguish a working import from an idle workstation.
                    legacy=db.execute("SELECT max(imported) FROM chats WHERE account=%s AND id=ANY(%s)",(account,ids)).fetchone()[0] if stamp is None else None
                    current=(stamp,legacy)
                    if current!=marker:
                        deadline=time.monotonic()+AGENT_WAIT_SECONDS
                        marker=current
                        if meta.get("publishCount"):
                            n=db.execute("SELECT count(*) FROM chats WHERE account=%s AND id=ANY(%s) AND imported IS NOT NULL AND NOT erased AND NOT replay_pending",(account,ids)).fetchone()[0]
                            meta["publishCount"](n,done)
                        if stamp:meta["reportProgress"]("Importing",f'{meta["label"]}: {done} of {len(ids)} chats reported')
                    remaining=deadline-time.monotonic()
                    cancelled=stopping()
                    if cancelled or remaining<=0:
                        # Capture any final acknowledgement racing the timeout under the row lock.
                        expired=control.execute("DELETE FROM worker_chat_requests WHERE id=%s AND outcome IS NULL AND (%s OR progress_at IS NOT DISTINCT FROM %s) RETURNING receipts",(ident,cancelled,stamp)).fetchone()
                        if expired is None:continue
                        receipts=expired[0]
                        if cancelled:return [receipts.get(cid) or dict(state="deferred",item=cid,reason="Stopped before receipt") for cid in ids]
                        finished={r[0] for r in db.execute("SELECT id FROM chats WHERE account=%s AND id=ANY(%s) AND imported IS NOT NULL AND NOT erased AND NOT replay_pending",(account,ids))}
                        return [receipts.get(cid) or (dict(state="imported",item=cid) if cid in finished else
                                dict(state="deferred",item=cid,reason="No final receipt after five minutes without reported progress")) for cid in ids]
                    time.sleep(min(2,remaining))
            finally:control.execute("DELETE FROM worker_chat_requests WHERE id=%s",(ident,))
    elif kind.startswith(("mlflow-","mongo-")):
        from mlflow_mongo import sync
        counts=sync({k:v for k,v in data.items() if k!="enabled"},db,meta["datasets"])
        return counts.get("unchanged",0)+counts.get("published",0)
    elif kind=="w11-drive":
        from mounted_drive import ingest
        mount,owner,folders=data
        archive=home/"drive-sources"
        failures=[]
        manifest=capture_selected(mount,owner,folders,archive,lambda path,exc:failures.append(dict(state="failed",item=path,reason=failure_reason(exc))),only=keys,whole=meta.get("wholeDrive",False))
        return failures+import_drive_items(db,archive,account,manifest,stopping=stopping)
    elif kind=="mounted-drive":
        root,m=data
        items=[o for o in m["items"] if (keys is None or o["path"] in keys) and o["path"] not in meta.get("invalid",()) and (not scope or o["path"]==scope or o["path"].startswith(scope.rstrip("/")+"/"))]
        return import_drive_items(db,root,account,m|{"items":items},home/"drive-sources",stopping)
    elif kind.startswith("saved-"):
        return server("node","src/ingestion/manual-documents.mjs",account,data,scope,env=env)
    elif kind=="github-repo":
        return server("node","src/ingestion/manual-github.mjs",account,data,env=env)
    elif kind=="drive-api":
        return server("node","src/ingestion/manual-drive.mjs",account,data,env=env)
    elif kind=="folder-markdown":
        device,inbox,folder,fid,origin=data
        if name:
            db.execute("INSERT INTO watched_folders(id,device,account,kind,folder,enabled,origin) OVERRIDING SYSTEM VALUE VALUES(%s,%s,%s,'markdown',%s,true,%s) ON CONFLICT(id) DO NOTHING",(int(fid),device,account,folder,origin))
        options={"DATABASE_URL":dsn}
        if keys is not None:options["CORTEX_RETRY_STDIN"]="1"
        return json.loads(subprocess.check_output(["node",str(release/"src/ingestion/manual-markdown.mjs"),device,account,str(inbox),folder,fid],
                                                  env=os.environ|options,input=json.dumps(keys).encode() if keys is not None else None))
    else:
        if kind.startswith("folder-"):
            device,inbox,folder,_,_=data
            root=(inbox/folder).resolve(strict=True)
            if root!=inbox.resolve(strict=True)/folder:raise ValueError("Aliased source folder")
            feed={"account":account,"kind":kind.removeprefix("folder-")}
        else:device,root,feed=data
        if feed.get("sessionLibrary"):feed=feed|{"chatIds":meta["chatIds"]}
        grant=read_config().get("workerGrants",{}).get(device,{})
        credential=os.environ[grant["tokenEnv"]] if grant.get("tokenEnv") else json.loads(os.environ["WORKERS"])[device]["token"]
        with tempfile.TemporaryDirectory(dir=home/"replay-control") as tmp:
            conf={"manual":True,"project":scope,"url":os.environ["CORTEX_API_URL"],"database":name,
                  "checkpoint":"/state/checkpoint.json","feeds":[feed|{"root":"/chosen"}]}
            if "chatIds" in meta:conf["chatIds"]=meta["chatIds"]
            direct=not name and "chatIds" in meta
            if direct:
                conf["selection"]=str(uuid.uuid4())
                conf["device"]=device
                db.execute("INSERT INTO worker_chat_requests(id,request_id,device,account,database_name,chat_ids,writer_key,direct) VALUES(%s,%s,%s,%s,'',%s::jsonb,'',true)",(conf["selection"],meta["requestId"],device,account,json.dumps(meta["chatIds"])))
                db.commit()
            report=Path(tmp)/"checkpoint.json.results"
            try:
                Path(tmp,"worker.json").write_text(json.dumps(conf))
                run_worker(tmp,root,credential,key if name else "")
            except subprocess.CalledProcessError:
                if not report.exists():raise
            finally:
                if direct:
                    db.execute("DELETE FROM worker_chat_requests WHERE id=%s",(conf["selection"],))
                    db.commit()
            results=json.loads(report.read_bytes()) if report.exists() else None
        if name and root.parent==Path(os.environ["CORTEX_CORPUS"])/"real":
            from real_corpus import register_sources
            with db.transaction():register_sources(db,root.parent.parent,account,home/"chat-originals",root,scope,{r["item"] for r in results if r["state"]=="imported"} if results is not None else set(meta["chatIds"]))
        return results


def import_drive_items(db,root,account,manifest,archive=None,stopping=lambda:False):
    from mounted_drive import ingest
    results=[]
    for row in manifest["items"]:
        if stopping():break
        try:
            if archive:publish_originals(root,archive,[row])
            with db.transaction():ingest(db,root,account,manifest|{"items":[row]})
            results.append(dict(state="imported",item=row["path"]))
        except Exception as exc:results.append(dict(state="failed",item=row["path"],reason=failure_reason(exc)))
    return results


def run_worker(tmp,root,credential,key):
    subprocess.run(["docker","run","--rm","--network","host","--user",f"{os.getuid()}:{os.getgid()}",
        "-e","WORKER_TOKEN","-e","CORTEX_RUN_KEY","-v",str(root)+":/chosen:ro","-v",tmp+":/state",
        "-v",os.environ["CORTEX_CONFIG"]+":/etc/cortex/config.yaml:ro",os.environ["WORKER_IMAGE"],"/state/worker.json","--once"],
        env=os.environ|{"WORKER_TOKEN":credential,"CORTEX_RUN_KEY":key},check=True)


def completion(outcomes):
    if any(o.get("index") for o in outcomes):return "Indexing incomplete"
    if outcomes and all(o["state"]=="failed" for o in outcomes):return "Failed"
    if any(o["state"] in ("failed","deferred") for o in outcomes):return "Completed with issues"
    return "Completed"


def retry_sources(choices,outcomes):
    """Build an allowlist from durable item identities, retaining any earlier narrowing."""
    groups={}
    for row in outcomes:
        if row.get("sourceId") and row["state"] in ("failed","deferred"):
            groups.setdefault(row["sourceId"],[]).append(row.get("key"))
    selected=[]
    for choice in choices:
        keys=groups.get(choice["id"])
        if not keys:continue
        if None not in keys:choice=choice|{"retryKeys":sorted(set(keys))}
        selected.append(choice)
    return selected


def process_request(home,control):
    request=control/"manual-request"
    refresh=control/"manual-refresh"
    job=None
    outcomes=[]
    plan=control/"manual-retry.json"
    can_retry=False
    has_request=request.exists()
    def status(phase,detail=""):
        save(control/"manual-status.json",{"id":job["id"] if job else None,"phase":phase,"detail":detail,"outcomes":outcomes,"canRetryItems":can_retry,
                                           "database":(job["name"] or "live") if job else None})
    try:
        refresh.unlink(missing_ok=True)
        job=json.loads(request.read_bytes()) if has_request else None
        def stopping():
            return job and not job.get("scheduled") and job.get("destination")=="live" and (control/("stop-"+job["id"])).exists()
        if stopping():
            status("Stopped","No new work started")
            return
        with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as live:
            if job and job.get("itemsOnly"):
                last=json.loads((control/"manual-status.json").read_bytes())
                if last["id"]==job["id"]:
                    if last["phase"] in ("Failed","Completed","Completed with issues","Indexing incomplete"):return
                    live.execute("DELETE FROM worker_chat_requests WHERE request_id=%s",(job["id"],))
                    live.execute("UPDATE ingest_runs SET status='ready',writer_hash=NULL WHERE name=%s AND status='loading' AND manual_request->>'retryOwner'=%s",(job["name"],job["id"]))
                    outcomes.extend(last.get("outcomes",[]))
                    raise ValueError("Item retry was interrupted. Inspect the destination before submitting again.")
                recipe=json.loads(plan.read_bytes())
                if last["id"]!=job["previous"] or recipe["receipt"]!=last["id"] or not last.get("canRetryItems"):
                    print("Ignored stale item retry receipt",flush=True)
                    return
                job.update(recipe)
                outcomes.extend(r for r in last["outcomes"] if not (r.get("sourceId") and r["state"] in ("failed","deferred")))
            if job and job.get("indexOnly"):
                last=json.loads((control/"manual-status.json").read_bytes())
                if last["id"]!=job["previous"] or last["database"]!=(job["name"] or "live") or last["phase"]!="Indexing incomplete":
                    raise ValueError("Indexing receipt changed")
                outcomes.extend(o for o in last["outcomes"] if not o.get("index"))
                dsn=os.environ["DATABASE_URL"]
                if job["name"]:
                    if not re.fullmatch(r"ingest_[a-z0-9_]{1,56}",job["name"]):raise ValueError("Invalid index destination")
                    dsn=urlunsplit(urlsplit(dsn)._replace(path="/"+job["name"]))
                status("Indexing")
                run_indexes(dsn,job["name"],outcomes)
                if last.get("canRetryItems"):
                    recipe=json.loads(plan.read_bytes())
                    if recipe["receipt"]==last["id"]:
                        save(plan,recipe|{"receipt":job["id"]})
                        can_retry=True
                status(completion(outcomes),"Index-only retry")
                return
            sources=catalog(live,read_config(),home,Path(os.environ["CORTEX_CORPUS"]))
            save(control/"manual-sources.json",[m for m,_ in sources.values()])
            if job:
                receipt=control/"manual-status.json"
                last=json.loads(receipt.read_bytes()) if receipt.exists() else {}
                if last.get("id")==job["id"]:
                    live.execute("DELETE FROM worker_chat_requests WHERE request_id=%s",(job["id"],))
                    if last["phase"] in ("Stopped","Failed","Completed","Completed with issues","Checks completed","Indexing incomplete"):return
                    if job.get("resumeChats"):
                        live.execute("UPDATE ingest_runs SET status='ready',writer_hash=NULL WHERE name=%s AND status='loading' AND manual_request->>'retryOwner'=%s",(job["name"],job["id"]))
                        raise ValueError("Resume interrupted. Check saved chat progress before resuming again.")
                    row=live.execute("SELECT status FROM ingest_runs WHERE name=%s AND manual_request->>'id'=%s",(job["name"],job["id"])).fetchone()
                    if row==("ready",):
                        status("Completed");return
                    live.execute("UPDATE ingest_runs SET status='failed',writer_hash=NULL,finished=now() WHERE name=%s AND manual_request->>'id'=%s AND status='loading'",(job["name"],job["id"]))
                    raise ValueError("Interrupted run. Inspect the destination before resubmitting.")
                status("Starting")
                summary=execute(job,sources,live,home,status,outcomes,lambda accounts,done,total,processed,phase: save(control/"job-progress.json",dict(accounts=accounts,completed=done,total=total,processed=processed,phase=phase)),stopping=stopping)
                if job.get("stopped"):
                    status("Stopped","Completed imports retained. Review outcomes for indexing issues.")
                    return
                if not job.get("verifyOnly"):
                    choices=retry_sources(job["sources"]+job.get("retryChoices",[]),outcomes)
                    can_retry=bool(choices)
                    if can_retry:save(plan,dict(receipt=job["id"],sources=choices,destination=job["destination"],name=job["name"],
                                                rootId=job.get("rootId",job["id"]),reuse=bool(job.get("reuse") or job.get("hasDestination"))))
                    status(completion(outcomes),summary)
    except Exception as error:
        status("Failed",str(error) if isinstance(error,ValueError) else type(error).__name__+" · see cortex-manual-ingest.service journal")
        raise
    finally:
        if has_request:
            (control/"job-progress.json").unlink(missing_ok=True)
            request.unlink(missing_ok=True)
            if job and job.get("id"):(control/("stop-"+job["id"])).unlink(missing_ok=True)


if __name__=="__main__":
    import fcntl
    home=Path(os.environ["PLATFORM_HOME"]); control=home/"replay-control"
    control.mkdir(exist_ok=True)
    with (control/"lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        if sys.argv[1:]==["scheduled"]:
            from automated_ingest import run_due
            run_due(home,control)
        else:process_request(home,control)
