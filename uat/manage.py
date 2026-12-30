"""Orchestrate the installed production release. Run from the Z440 replay service."""
import fcntl
import json
import os
from pathlib import Path
import secrets
import hashlib
from datetime import datetime,timezone
from urllib.parse import urlsplit,urlunsplit
from psycopg import sql
import subprocess
import sys
import tempfile
import time

import psycopg
import requests

home=Path.home()/"cortex"
release=Path(__file__).resolve().parents[1]
control=home/"replay-control"
corpus=Path(os.environ["CORTEX_CORPUS"])
account=os.environ["CORTEX_CORPUS_ACCOUNT"]
project=os.environ["CORTEX_HINDSIGHT_PROJECT"]
tag=os.environ["CORTEX_TAG"]
compose=["docker","compose","-p","cortex","-f",str(home/"compose.yaml"),"-f",str(home/"replay-ui.yaml")]
timers=["cortex-import-worker","cortex-nuresa-sync","cortex-passage-index"]

def run(*cmd):
    subprocess.run(cmd,cwd=release,check=True,stdin=subprocess.DEVNULL)

def status(phase,detail=""):
    tmp=control/"status.tmp"
    tmp.write_text(json.dumps(dict(phase=phase,release=tag,detail=detail)))
    tmp.replace(control/"status.json")

def scalar(db,sql,params=()):
    return db.execute(sql,params).fetchone()[0]

def ready():
    for _ in range(60):
        try:
            if requests.get(os.environ["CORTEX_API_URL"],timeout=2).ok:return
        except requests.RequestException:pass
        time.sleep(1)
    raise RuntimeError("Cortex did not become ready")

def replay():
    status("Checking release and inference")
    image=subprocess.check_output(["docker","inspect","cortex-server-1","--format","{{.Config.Image}}"],text=True).strip()
    if image!="ghcr.io/amperie/cortex-server:"+tag or release.name!=tag:
        raise RuntimeError("Server and replay release differ")
    worker="ghcr.io/amperie/cortex-worker:"+tag
    run("docker","image","inspect","--format","{{.Id}}",worker)

    status("Checking frozen inputs")
    if (corpus/"real").is_dir():
        from real_corpus import prepare
        prepare(corpus,account,os.environ["CORTEX_API_URL"])
    else:run(sys.executable,"uat/import.py","--prepare")
    if sys.argv[1:]==["--prepare"]:
        status("Inputs prepared");return
    status("Checking production ingestion classifier")
    try:
        setting=requests.get(os.environ["CORTEX_API_URL"]+"/api/remote-inference",
                             headers={"Authorization":"Bearer "+os.environ["ADMIN_TOKEN"]},timeout=5)
        setting.raise_for_status()
        for route in (("local","openai") if setting.json()["enabled"] and os.environ.get("OPENAI_API_KEY") else ("local",)):
            run("docker","exec","cortex-server-1","node","src/probe-ingestion.mjs",account,route)
    except subprocess.CalledProcessError as error:
        raise RuntimeError("Production import_relevance route unavailable; no new ingest has started") from error
    if sys.argv[1:]==["--check"]:
        status("Preflight passed");return
    provision=os.environ.get("CORTEX_PROVISION_DSN")
    if not provision:raise RuntimeError("CORTEX_PROVISION_DSN is required on the production replay host")
    name=datetime.now(timezone.utc).strftime("ingest_%Y%m%d_%H%M%S_")+secrets.token_hex(4)
    secret=secrets.token_hex(32)
    def target(dsn):
        u=urlsplit(dsn)
        if u.scheme not in ("postgres","postgresql"):raise RuntimeError("Provisioning requires a PostgreSQL URL")
        return urlunsplit(u._replace(path="/"+name))
    live=os.environ["DATABASE_URL"]
    with psycopg.connect(live,autocommit=True) as catalog:
        owner=scalar(catalog,"SELECT current_user")
        with psycopg.connect(provision,autocommit=True) as admin:
            admin.execute(sql.SQL("CREATE DATABASE {} OWNER {} TEMPLATE template0").format(sql.Identifier(name),sql.Identifier(owner)))
        digest=hashlib.sha256((corpus/"all-inputs-v1.json").read_bytes()).hexdigest()
        catalog.execute("INSERT INTO ingest_runs(name,release,status,corpus_hash,account,writer_hash) VALUES(%s,%s,'loading',%s,%s,%s)",
                        (name,tag,digest,account,hashlib.sha256(secret.encode()).hexdigest()))
        try:
            with psycopg.connect(provision,dbname=name,autocommit=True) as admin:admin.execute("CREATE EXTENSION vector")
            os.environ.update(DATABASE_URL=target(live),CORTEX_DATABASE=name,CORTEX_RUN_KEY=secret,CORTEX_HINDSIGHT_BANK=name)
            run("docker","exec","-e","DATABASE_URL","cortex-server-1","node","src/migrate.mjs")
            with psycopg.connect(os.environ["DATABASE_URL"]) as db:
                db.execute((release/"deploy/passage-embeddings.sql").read_text())
            import_and_verify(worker,secret,catalog,name)
        except BaseException:
            catalog.execute("UPDATE ingest_runs SET status='failed',finished=now(),writer_hash=NULL WHERE name=%s",(name,))
            raise
        catalog.execute("UPDATE ingest_runs SET status='ready',finished=now(),writer_hash=NULL WHERE name=%s",(name,))

def import_and_verify(worker,secret,catalog,name):
    with tempfile.TemporaryDirectory(dir=corpus) as state:
        status("Importing sources and classifying turns")
        real=(corpus/"real").is_dir()
        if real:
            from real_corpus import prepare
            prepare(corpus,account,os.environ["CORTEX_API_URL"],True)
        else:run(sys.executable,"uat/import.py")
        os.environ["WORKER_TOKEN"]=secret
        run("docker","run","--rm","--network","host","--user",f"{os.getuid()}:{os.getgid()}","-e","WORKER_TOKEN",
            "--mount",f"type=bind,src={Path(os.getenv('CORTEX_CONFIG',home/'config.yaml')).resolve(strict=True)},dst=/etc/cortex/config.yaml,readonly",
            "-e","CODEX_HOME=/titles","-v",str(release/"uat"/"enrolled-titles")+":/titles:ro","-v",str(corpus)+":/fixture:ro","-v",state+":/state",worker,"/fixture/worker.json","--once")
    with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True) as db:
        expected=json.loads((corpus/"expected.json").read_text())
        if scalar(db,"SELECT count(*) FROM chats WHERE imported IS NOT NULL")!=len(expected):
            raise RuntimeError("Chat import pending or incomplete; inspect production decisions")
        if real:
            from real_corpus import register_sources
            with db.transaction():register_sources(db,corpus,account,home/"chat-originals")
        if real and scalar(db,"SELECT count(*) FROM chat_research_digests WHERE grouping_key IS NOT NULL")!=len(expected):raise RuntimeError("Durable grouping incomplete")
        if not real and (scalar(db,"SELECT count(*) FROM documents")!=7 or scalar(db,"SELECT count(*) FROM documents WHERE kind='pdf' AND original_sha256 IS NOT NULL")!=4):
            raise RuntimeError("Document or original-file imports incomplete")
        if not real and scalar(db,"SELECT count(*) FROM chat_files WHERE status='stored'")!=7:
            raise RuntimeError("Generated Markdown or metadata files missing")
        for key in (() if real else ("canopy","estuary","transit")):
            with db.transaction():
                db.execute("SELECT set_config('cortex.account',%s,true),set_config('cortex.project',%s,true)",(account,key))
                if scalar(db,"SELECT count(*) FROM source_records WHERE account=%s AND project=%s AND visible",(account,key))!=3:
                    raise RuntimeError("Structured source import incomplete for "+key)
        expected=json.loads((corpus/"expected.json").read_text())
        for chat,n in expected.items():
            if scalar(db,"SELECT count(DISTINCT turn) FROM import_decisions WHERE account=%s AND id=%s",(account,chat))!=n:
                raise RuntimeError("Incomplete classifier receipts for "+chat)
        attempts=scalar(catalog,"SELECT count(*) FROM llm_job_attempts WHERE workspace=%s AND starts_with(job_id,%s) AND task='import_relevance' AND status='completed'",(account,name+':import:'))
        if not real and attempts<sum(expected.values()):raise RuntimeError("Missing completed LLM attempts")
        db.execute("INSERT INTO hindsight_chats SELECT account,id FROM chats WHERE account=%s AND project=%s AND imported IS NOT NULL ON CONFLICT DO NOTHING",
                   (account,project))
        if (corpus/"drive-manifest.sha256").exists():
            from mounted_drive import ingest
            root=home/"drive-sources"
            if hashlib.sha256((root/"manifest.json").read_bytes()).hexdigest()!=(corpus/"drive-manifest.sha256").read_text().strip():raise RuntimeError("Drive snapshot changed")
            with db.transaction():ingest(db,root,account)
        status("Indexing passages and reconciling Hindsight")
        deadline=time.monotonic()+600
        while True:
            run("docker","exec","-e","DATABASE_URL","-e","CORTEX_HINDSIGHT_BANK","cortex-server-1","node","src/hindsight.mjs")
            if scalar(db,"SELECT count(*) FROM hindsight_message_sources") and not scalar(db,"SELECT count(*) FROM hindsight_message_sources s LEFT JOIN hindsight_documents d USING(document_id) WHERE d.ready IS DISTINCT FROM true"):
                break
            if time.monotonic()>deadline:raise RuntimeError("Incomplete Hindsight projection")
            time.sleep(3)
        run("docker","exec","-e","DATABASE_URL","-e","CORTEX_EMBED_REVISION","cortex-server-1","node","deploy/run-passage-index.mjs")
        vectors=scalar(db,"SELECT count(*) FROM passage_embeddings")
        memories=scalar(db,"SELECT count(*) FROM hindsight_documents WHERE ready")
        if not vectors or not memories:raise RuntimeError("Missing search projections")
        status("Ready for review",f"{attempts} completed classifier calls · {vectors} passage vectors · {memories} Hindsight documents")

if __name__=="__main__":
    if sys.argv[1:] not in (["--prepare"],["--check"],["--run"]):
        raise SystemExit("Choose --prepare, --check or --run")
    with (control/"lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:replay()
        except Exception as e:
            status("Replay stopped",str(e) if isinstance(e,RuntimeError) else "See cortex-replay.service journal")
            raise
        finally:(control/"request").unlink(missing_ok=True)
