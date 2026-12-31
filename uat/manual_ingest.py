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
from personal_drive import capture_selected, publish_originals


def save(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value), encoding="utf8")
    tmp.chmod(0o644)
    tmp.replace(path)


def catalog(db, config, home, corpus):
    sources = {}
    def add(kind, key, label, account, data, filter="", unavailable="", opt_in=False):
        ident = hashlib.sha256(json.dumps([kind,key], sort_keys=True).encode()).hexdigest()
        sources[ident] = (dict(id=ident, kind=kind, label=label, account=account, filter=filter, unavailable=unavailable, optIn=opt_in), data)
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
        add("codex-local",str(root),"Local Codex chats",account,(owner,root,feed),
            unavailable=f"Start the Windows agent and refresh sources, or mount the session folders under {root}." if not available else "" if owner else "Workspace has no worker grant")
    for root in sorted((corpus/"real").glob("*")):
        if root.is_dir():
            add("codex-local",str(root),"Frozen chats · "+root.name,account,(owner,root,dict(kind="codex-local",account=account)),
                "Exact project","" if owner else "Workspace has no worker grant")
    labels={(t["account"],t["tracking_uri"]):t["label"] for t in config.get("mlflowTrackers",[])}
    for ac,login,repos in db.execute("SELECT account,login,repositories FROM github_connections ORDER BY account"):
        for repo in repos:
            add("github-repo",[ac,repo["id"]],repo["name"],ac,repo["id"],opt_in=True)
            visibility="Private" if repo["private"] else "Public"
            next(reversed(sources.values()))[0]["detail"]=f'{visibility} · {repo["branch"]} · GitHub user {login} · Workspace {ac}'
    trackers={key:{} for key in labels}
    for name,source in config.get("syncSources",{}).items():
        trackers.setdefault((source["account"],source["tracking_uri"]),{})[str(source["experiment_id"])]=source
        if source.get("collection"):
            add("mongo-states",[name,"mongo-states"],source["mongo_db"]+"."+source["collection"],source["account"],source,
                opt_in=source.get("enabled") is not True)
    for (ac,uri),enrolled in trackers.items():
        origin=urlsplit(uri).hostname or ac
        if urlsplit(uri).port:origin+=":"+str(urlsplit(uri).port)
        origin=labels.get((ac,uri),origin)
        try:
            from mlflow import MlflowClient
            from mlflow_mongo import paged
            client=MlflowClient(tracking_uri=uri)
            experiments=list(paged(lambda token:client.search_experiments(max_results=100,page_token=token)))
        except Exception:
            reason=f"Check the {urlsplit(uri).netloc} Databricks profile on the ingest host and refresh." if uri.startswith("databricks://") else "Check the tracking server and refresh."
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
    root=corpus/"drive-sources"
    if not (root/"manifest.json").is_file():root=home/"drive-sources"
    if (root/"manifest.json").is_file():
        manifest=json.loads((root/"manifest.json").read_bytes())
        for m in manifest.get("sources",[manifest]):
            if m["account"].casefold()==owner.casefold() and Path(personal["mountPath"]).is_mount():continue
            add("mounted-drive",m["account"],m["account"],account,(root,m),"Relative folder or file")
    if owner:
        mount=Path(personal.get("mountPath","/mnt/cortex-w11-my-drive"))
        try:
            with os.scandir(mount) as entries:
                available=next(entries,None) is not None
        except OSError:
            available=False
        add("w11-drive",owner,owner+" · W11 My Drive",account,(mount,owner),
            unavailable="" if available else "W11 Drive mount offline")
        meta=next(reversed(sources.values()))[0]
        meta["readingRoot"]=personal["readingFolder"]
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
        if data is None:continue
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
        if meta["kind"]=="codex-local" and meta["label"].startswith("Frozen chats"):
            folder=data[1]
            meta["testPreset"]=re.sub(r"[^a-z0-9]","",folder.name.lower()) in ("nuresa","agentswarm","neuralsignal","franki")
        if meta["kind"]=="mongo-states":
            meta["detail"]=f'Published research states for {data["project"]} · Account {meta["account"]}'
        if meta["kind"]=="mounted-drive":
            items=data[1]["items"]
            files=sum(i.get("state")=="archived" for i in items)
            folders=sum(i.get("kind")=="folder" for i in items)
            meta["detail"]=f"{files} archived files · {folders} folders · {len(items)-files-folders} metadata-only entries"
            meta["count"]=len(items)
            meta["testPreset"]=data[1]["account"].lower()=="research@nuresa.ai"
            meta["readingFolder"]=data[1]["account"].casefold()==owner.casefold() and all(
                item["path"].split("/")[0]==personal["readingFolder"] for item in data[1]["items"])
    return sources


def execute(job, sources, live, home, status):
    destination=job["destination"]
    name=job["name"]
    if destination not in ("live","new") or (destination=="new" and not re.fullmatch(r"ingest_[a-z0-9_]{1,56}",name)) or (destination=="live" and name):
        raise ValueError("Invalid destination")
    selected=[]
    seen=set()
    for choice in job["sources"]:
        ident=choice["id"]; scope=choice["filter"]
        meta,data=sources[ident]
        if (meta["optIn"] and choice.get("enableOnce") is not True) or ident in seen or meta["unavailable"] or not isinstance(scope,str) or len(scope)>512 or (scope and not meta["filter"]):
            raise ValueError("Invalid or unavailable source")
        if meta["kind"]=="w11-drive":
            data=(*data,choice.get("folders"))
        if "chats" in meta:
            eligible={c["id"] for c in meta["chats"] if not scope or c["project"]==scope}
            chosen=choice.get("chatIds",sorted(eligible))
            if not chosen or not set(chosen)<=eligible:raise ValueError("Chat selection changed. Refresh sources.")
            meta=meta|{"chatIds":chosen}
        elif "chatIds" in choice:raise ValueError("Unexpected chat selection")
        seen.add(ident);selected.append((meta,data,scope))
    if not selected:raise ValueError("Select a source")
    # A metrics pass already enumerates runs. Submit all selected datasets
    # of one enrollment to the connector in the same transaction.
    grouped={}
    work=[]
    for meta,data,scope in selected:
        if meta["kind"] in ("mlflow-experiment","mongo-states"):
            group=json.dumps(data,sort_keys=True)
            if group not in grouped:
                grouped[group]=set()
                work.append((meta|{"datasets":grouped[group]},data,scope))
            grouped[group].update(("mlflow-runs","mlflow-metrics") if meta["kind"]=="mlflow-experiment" else ("mongo-states",))
        else:work.append((meta,data,scope))
    checks=[]
    for meta,data,scope in work:
        kind=meta["kind"]
        status("Checking source",meta["label"])
        if "chatIds" in meta:
            if kind=="worker-codex":
                ac=meta["account"]
                chats=dict(live.execute("SELECT id,choice FROM chats WHERE account=%s AND choice IS NOT NULL",(ac,)))
                projects=dict(live.execute("SELECT project,choice FROM projects WHERE account=%s",(ac,)))
            else:
                import requests
                grant=read_config()["workerGrants"][data[0]]
                token=os.environ[grant["tokenEnv"]] if grant.get("tokenEnv") else json.loads(os.environ["WORKERS"])[data[0]]["token"]
                policy=requests.post(os.environ["CORTEX_API_URL"]+"/api/policy",json={"account":meta["account"]},
                                     headers={"Authorization":"Bearer "+token},timeout=15)
                policy.raise_for_status()
                rules=policy.json()
                chats={c["id"]:c["choice"] for c in rules["chats"]}
                projects={p["project"]:p["choice"] for p in rules["projects"]}
            if not name:
                ids=set(meta["chatIds"])
                for chat in meta["chats"]:
                    if chat["id"] in ids:
                        choices=(chats.get(chat["id"]),projects.get(chat["project"]))
                        if "skip" in choices or "include" not in choices:
                            raise ValueError("Live import rules exclude "+chat["title"]+". Choose a new database or update its import rule.")
            amount=f'{len(meta["chatIds"])} chats'
        elif kind=="mounted-drive":
            root,manifest=data
            items=[i for i in manifest["items"] if not scope or i["path"]==scope or i["path"].startswith(scope.rstrip("/")+"/")]
            if not items:raise ValueError("No matching Drive items")
            for digest in {i["sha256"] for i in items if i.get("sha256")}:
                if not re.fullmatch("[0-9a-f]{64}",digest):raise ValueError("Invalid Drive blob ID")
                with (root/"blobs"/digest).open("rb") as stream:
                    h=hashlib.sha256()
                    while chunk:=stream.read(1024*1024):h.update(chunk)
                if h.hexdigest()!=digest:raise ValueError("Drive original failed checksum")
            amount=f"{len(items)} items"
        elif kind.startswith("saved-"):
            count=live.execute("SELECT count(*) FROM documents WHERE account=%s AND kind=%s AND import_enabled AND strpos(lower(title),lower(%s))>0",(meta["account"],data,scope)).fetchone()[0]
            if not count:raise ValueError("No matching saved documents")
            server("node","src/ingestion/manual-documents.mjs",meta["account"],data,scope,"--check",env={"CORTEX_TARGET_DSN":os.environ["DATABASE_URL"]})
            amount=f"{count} documents"
        elif kind=="w11-drive":
            mount,owner,folders=data
            with tempfile.TemporaryDirectory(dir=home) as tmp:
                manifest=capture_selected(mount,owner,folders,Path(tmp))
            amount=f'{len(manifest["items"])} Drive items'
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
            subprocess.run(["node",str(release/"src/ingestion/manual-markdown.mjs"),device,meta["account"],str(inbox),folder,fid,"--check"],check=True)
            amount="folder scanned"
        else:raise ValueError("Unsupported source: "+kind)
        checks.append(meta["label"]+" · "+amount)
    if name:
        provision=os.getenv("CORTEX_PROVISION_DSN")
        if not provision:raise ValueError("New databases require CORTEX_PROVISION_DSN in the checkout .env")
        with psycopg.connect(provision,connect_timeout=10) as admin:
            if not admin.execute("SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname=current_user").fetchone()[0]:
                raise ValueError("Provisioning role cannot create databases")
    if job.get("verifyOnly"):
        status("Checks completed","; ".join(checks))
        return
    dsn=os.environ["DATABASE_URL"]
    key=secrets.token_hex(32)
    created=False
    try:
        if name:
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
            dsn=urlunsplit(urlsplit(dsn)._replace(path="/"+name))
            with psycopg.connect(provision,dbname=name,autocommit=True) as admin:admin.execute("CREATE EXTENSION vector")
            server("node","src/migrate.mjs",env={"DATABASE_URL":dsn})
            with psycopg.connect(dsn) as db:db.execute((release/"deploy/passage-embeddings.sql").read_text())
        with psycopg.connect(dsn,autocommit=True) as target:
            for meta,data,scope in work:
                status("Waiting for Windows agent" if meta["kind"]=="worker-codex" else "Importing",meta["label"])
                import_one(target,meta|{"requestId":job["id"]},data,scope,home,name,key,dsn)
        status("Indexing",name or "Live database")
        env={"DATABASE_URL":dsn, "CORTEX_EMBED_REVISION":os.environ["CORTEX_EMBED_REVISION"]}
        if name:env["CORTEX_HINDSIGHT_BANK"]=name
        server("node","src/hindsight.mjs","--wait",env=env)
        server("node","deploy/run-passage-index.mjs",env=env)
        if created:live.execute("UPDATE ingest_runs SET status='ready',finished=now(),writer_hash=NULL WHERE name=%s",(name,))
    except BaseException:
        if created:live.execute("UPDATE ingest_runs SET status='failed',finished=now(),writer_hash=NULL WHERE name=%s",(name,))
        raise


def server(*args,env):
    flags=[part for key in env for part in ("-e",key)]
    subprocess.run(["docker","exec",*flags,"cortex-server-1",*args],env=os.environ|env,check=True)


def import_one(db,meta,data,scope,home,name,key,dsn):
    kind=meta["kind"];account=meta["account"]
    if kind=="worker-codex":
        ident=str(uuid.uuid4())
        with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as control:
            control.execute("INSERT INTO worker_chat_requests(id,request_id,device,account,database_name,chat_ids,writer_key) VALUES(%s,%s,%s,%s,%s,%s::jsonb,%s)",(ident,meta["requestId"],data[0],account,name,json.dumps(meta["chatIds"]),key if name else ""))
            try:
                while True:
                    outcome=control.execute("SELECT outcome FROM worker_chat_requests WHERE id=%s",(ident,)).fetchone()[0]
                    if outcome=="completed":break
                    if outcome:raise ValueError(outcome)
                    time.sleep(2)
            finally:control.execute("DELETE FROM worker_chat_requests WHERE id=%s",(ident,))
    elif kind.startswith(("mlflow-","mongo-")):
        from mlflow_mongo import sync
        sync({k:v for k,v in data.items() if k!="enabled"},db,meta["datasets"])
    elif kind=="w11-drive":
        from mounted_drive import ingest
        mount,owner,folders=data
        archive=home/"drive-sources"
        manifest=capture_selected(mount,owner,folders,archive)
        with db.transaction():ingest(db,archive,account,manifest)
    elif kind=="mounted-drive":
        from mounted_drive import ingest
        root,m=data
        items=[o for o in m["items"] if not scope or o["path"]==scope or o["path"].startswith(scope.rstrip("/")+"/")]
        if scope and not items:raise ValueError("No matching Drive path")
        publish_originals(root,home/"drive-sources",items)
        with db.transaction():ingest(db,root,account,m|{"items":items})
    elif kind.startswith("saved-"):
        server("node","src/ingestion/manual-documents.mjs",account,data,scope,env={"CORTEX_TARGET_DSN":dsn})
    elif kind=="github-repo":
        server("node","src/ingestion/manual-github.mjs",account,data,env={"CORTEX_TARGET_DSN":dsn})
    elif kind=="drive-api":
        server("node","src/ingestion/manual-drive.mjs",account,data,env={"CORTEX_TARGET_DSN":dsn})
    elif kind=="folder-markdown":
        device,inbox,folder,fid,origin=data
        if name:
            db.execute("INSERT INTO watched_folders(id,device,account,kind,folder,enabled,origin) OVERRIDING SYSTEM VALUE VALUES(%s,%s,%s,'markdown',%s,true,%s)",(int(fid),device,account,folder,origin))
        subprocess.run(["node",str(release/"src/ingestion/manual-markdown.mjs"),device,account,str(inbox),folder,fid],
                       env=os.environ|{"DATABASE_URL":dsn},check=True)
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
            Path(tmp,"worker.json").write_text(json.dumps(conf))
            run_worker(tmp,root,credential,key if name else "")
        if name and root.parent==Path(os.environ["CORTEX_CORPUS"])/"real":
            from real_corpus import register_sources
            with db.transaction():register_sources(db,root.parent.parent,account,home/"chat-originals",root,scope,set(meta["chatIds"]))


def run_worker(tmp,root,credential,key):
    subprocess.run(["docker","run","--rm","--network","host","--user",f"{os.getuid()}:{os.getgid()}",
        "-e","WORKER_TOKEN","-e","CORTEX_RUN_KEY","-v",str(root)+":/chosen:ro","-v",tmp+":/state",
        "-v",os.environ["CORTEX_CONFIG"]+":/etc/cortex/config.yaml:ro",os.environ["WORKER_IMAGE"],"/state/worker.json","--once"],
        env=os.environ|{"WORKER_TOKEN":credential,"CORTEX_RUN_KEY":key},check=True)


def process_request(home,control):
    request=control/"manual-request"
    refresh=control/"manual-refresh"
    job=None
    has_request=request.exists()
    def status(phase,detail=""):
        save(control/"manual-status.json",{"id":job["id"] if job else None,"phase":phase,"detail":detail,
                                           "database":(job["name"] or "live") if job else None})
    try:
        refresh.unlink(missing_ok=True)
        job=json.loads(request.read_bytes()) if has_request else None
        with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as live:
            sources=catalog(live,read_config(),home,Path(os.environ["CORTEX_CORPUS"]))
            save(control/"manual-sources.json",[m for m,_ in sources.values()])
            if job:
                receipt=control/"manual-status.json"
                last=json.loads(receipt.read_bytes()) if receipt.exists() else {}
                if last.get("id")==job["id"]:
                    live.execute("DELETE FROM worker_chat_requests WHERE request_id=%s",(job["id"],))
                    if last["phase"] in ("Failed","Completed"):return
                    row=live.execute("SELECT status FROM ingest_runs WHERE name=%s AND manual_request->>'id'=%s",(job["name"],job["id"])).fetchone()
                    if row==("ready",):
                        status("Completed");return
                    live.execute("UPDATE ingest_runs SET status='failed',writer_hash=NULL,finished=now() WHERE name=%s AND manual_request->>'id'=%s AND status='loading'",(job["name"],job["id"]))
                    raise ValueError("Interrupted run. Inspect the destination before resubmitting.")
                status("Starting")
                execute(job,sources,live,home,status)
                if not job.get("verifyOnly"):status("Completed",f'{len(job["sources"])} source selections processed')
    except Exception as error:
        status("Failed",str(error) if isinstance(error,ValueError) else type(error).__name__+" · see cortex-manual-ingest.service journal")
        raise
    finally:
        if has_request:request.unlink(missing_ok=True)


if __name__=="__main__":
    import fcntl
    home=Path(os.environ["PLATFORM_HOME"]); control=home/"replay-control"
    control.mkdir(exist_ok=True)
    with (control/"lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        process_request(home,control)
