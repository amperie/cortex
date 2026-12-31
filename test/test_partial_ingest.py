"""Exercise partial ingest and index-only retry through Chrome, the HTTP API and PostgreSQL."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from urllib.parse import urlsplit,urlunsplit
from uuid import uuid4
from unittest.mock import patch

import psycopg
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"uat"))
import manual_ingest as ingest


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"),"requires disposable PostgreSQL")
class PartialImport(unittest.TestCase):
    def test_live_picker_previews_exclusions_and_grants_one_run(self):
        db=os.environ["TEST_DATABASE_URL"]
        account="picker-"+uuid4().hex
        chats=[dict(id=key,title=key,project=project,archived=False) for key,project in
               [("once","lab"),("omit","lab"),("excluded","lab"),("private","blocked-project"),("new-skip","lab")]]
        source=dict(id="picker",kind="worker-codex",label="Local library",account=account,
                    optIn=False,unavailable="",filter="",chats=chats)
        with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
            home=Path(tmp);control=home/"control";control.mkdir()
            (home/"sessions").mkdir()
            for chat in chats:
                events=[dict(type="session_meta",payload=dict(id=chat["id"],cwd=chat["project"],thread_name=chat["title"])),
                        dict(type="event_msg",payload=dict(type="user_message",message="Selected observation"))]
                (home/"sessions"/("rollout-"+chat["id"]+".jsonl")).write_text("\n".join(map(json.dumps,events)))
            sock.bind(("127.0.0.1",0));port=sock.getsockname()[1];sock.close()
            url=f"http://127.0.0.1:{port}"
            token=uuid4().hex
            env=dict(DATABASE_URL=db,CORTEX_REPLAY_CONTROL=str(control),CORTEX_CORPUS=tmp,PORT=str(port),
                     CORTEX_NO_AUTH="1",WORKERS=json.dumps({"w11":{"accounts":[account],"token":token}}),WORKER_TOKEN=token,
                     CORTEX_LOG_FILE=str(home/"capture.log"))
            conf=home/"agent.json"
            conf.write_text(json.dumps(dict(url=url,device="w11",pickerAccount=account,codexHome=tmp,checkpoint=str(home/"checkpoint"),feeds=[])))
            with patch.dict(os.environ,env), psycopg.connect(db,autocommit=True) as live:
                subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
                live.execute("INSERT INTO projects(account,project,choice) VALUES(%s,'blocked-project','skip')",(account,))
                live.execute("INSERT INTO chats(account,id,title,project,choice) VALUES(%s,'excluded','excluded','lab','skip')",(account,))
                ingest.save(control/"manual-sources.json",[source])
                api=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT)
                try:
                    with sync_playwright() as pw:
                        browser=pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"))
                        page=browser.new_page()
                        for _ in range(100):
                            try:
                                if page.request.get(url).ok:break
                            except Exception:pass
                            time.sleep(.1)
                        page.goto(url+"/#ingest")
                        page.locator("#manual-ingest input[value=live]").check()
                        page.locator(".source").first.wait_for()
                        page.locator("#ingest-preset").select_option("all")
                        page.locator(".source-row input[value=omit]").evaluate("(e)=>e.click()")
                        preview=page.locator("#ingest-preview")
                        for label in ("2 to import","2 to skip","excluded (excluded) · Chat explicitly skipped",
                                      "private (private) · Project explicitly skipped: blocked-project"):
                            expect(preview).to_contain_text(label)
                        with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.status==202):
                            page.locator("#ingest-run").click()
                        with patch.object(ingest,"catalog",return_value={"picker":(source,("w11",))}),patch.object(ingest,"run_indexes"),ThreadPoolExecutor(1) as executor:
                            runner=executor.submit(ingest.process_request,home,control)
                            for _ in range(100):
                                job=live.execute("SELECT id::text,chat_ids FROM worker_chat_requests WHERE account=%s",(account,)).fetchone()
                                if job or runner.done():break
                                time.sleep(.1)
                            if not job:runner.result()
                            self.assertCountEqual(job[1],["once","new-skip"])
                            live.execute("INSERT INTO chats(account,id,title,project,choice) VALUES(%s,'new-skip','changed','lab','skip')",(account,))
                            post=lambda op,b,headers={}:page.request.post(url+"/api/"+op,data=dict(account=account,**b),headers={"Authorization":"Bearer "+token,**headers})
                            selection={"x-cortex-chat-selection":job[0]}
                            self.assertEqual(post("discover",dict(id="omit",title="omit",project="lab"),selection).status,403)
                            worker=subprocess.run(["node","src/worker.mjs",str(conf),"--once"],cwd=ROOT,capture_output=True,text=True,timeout=30)
                            self.assertEqual(worker.returncode,0,worker.stderr)
                            runner.result(timeout=15)
                        expect(page.locator("#ingest-status")).to_contain_text("Completed",timeout=10000)
                        rows=live.execute("SELECT id,choice FROM chats WHERE account=%s AND imported IS NOT NULL",(account,)).fetchall()
                        self.assertEqual(rows,[("once",None)])
                        self.assertEqual(live.execute("SELECT excerpt FROM hydrated_passages WHERE account=%s AND record='once'",(account,)).fetchall(),[("Selected observation",)])
                        data=dict(id="once",title="once",project="lab")
                        self.assertEqual(post("discover",data,selection).status,403)
                        self.assertEqual(post("discover",data).json()["effective"],"review")

                        # Exercise the host-run collector with the same worker outside a container.
                        (home/"replay-control").mkdir()
                        def run_direct(tmp,root,credential,key):
                            path=Path(tmp)/"worker.json"
                            cfg=json.loads(path.read_text())
                            cfg["checkpoint"]=str(Path(tmp)/"checkpoint.json")
                            cfg["feeds"][0]["root"]=str(root)
                            path.write_text(json.dumps(cfg))
                            subprocess.run(["node","src/worker.mjs",str(path),"--once"],cwd=ROOT,check=True)
                        direct=dict(kind="codex-local",account=account,requestId=str(uuid4()),chatIds=["omit"])
                        with patch.dict(os.environ,CORTEX_API_URL=url),patch.object(ingest,"run_worker",side_effect=run_direct):
                            result=ingest.import_one(live,direct,("w11",home,dict(kind="codex-local",account=account,sessionLibrary=True)),"",home,"","",db)
                        self.assertEqual([(r["item"],r["state"]) for r in result],[("omit","imported")])
                        self.assertFalse(live.execute("SELECT 1 FROM worker_chat_requests WHERE account=%s",(account,)).fetchone())
                        browser.close()
                finally:api.terminate();api.wait(timeout=10)

    def test_picker_extends_idle_deadline_and_keeps_acknowledged_items(self):
        db=os.environ["TEST_DATABASE_URL"]
        request=str(uuid4())
        meta=dict(kind="worker-codex",account="fixture",requestId=request,chatIds=["a","b","c"],label="Agent",reportProgress=lambda *args:None)
        now=0
        with psycopg.connect(db,autocommit=True) as live, patch.dict(os.environ,DATABASE_URL=db):
            subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
            def tick(seconds):
                nonlocal now
                now+=seconds
                if now==6:
                    live.execute("UPDATE worker_chat_requests SET progress_at=now() WHERE request_id=%s",(request,))
                if now in (2,4):
                    item="a" if now==2 else "b"
                    receipt={item:dict(item=item,state="imported",reason="")}
                    live.execute("UPDATE worker_chat_requests SET progress_at=now(),receipts=receipts||%s::jsonb WHERE request_id=%s",(json.dumps(receipt),request))
            with patch.object(ingest,"AGENT_WAIT_SECONDS",3),patch.object(ingest.time,"monotonic",lambda:now),patch.object(ingest.time,"sleep",tick):
                rows=ingest.import_one(live,meta,("w11",),"",None,"","","")
            self.assertEqual(now,9)
            self.assertEqual([r["state"] for r in rows],["imported","imported","deferred"])

    def test_reconcile_legacy_chats_and_resume_same_database(self):
        db=os.environ["TEST_DATABASE_URL"]
        name="ingest_"+uuid4().hex
        ids=[str(i) for i in range(495)]
        source=dict(id="w11",chatIds=ids,filter="")
        recipe=dict(id=str(uuid4()),sources=[source],selected=[dict(kind="worker-codex",account="fixture")])
        with tempfile.TemporaryDirectory() as tmp, psycopg.connect(db,autocommit=True) as live:
            subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,env=os.environ|{"DATABASE_URL":db},check=True)
            live.execute("CREATE DATABASE "+name)
            target=urlunsplit(urlsplit(db)._replace(path="/"+name))
            script="""import pg from 'pg';import {savedChatProgress} from './src/ingestion/manual-ingest.mjs';
                const control=new pg.Pool({connectionString:process.env.DATABASE_URL});
                try{console.log(JSON.stringify(await savedChatProgress(control,()=>new pg.Pool({connectionString:process.env.TARGET}),process.env.CONTROL,process.env.NAME,process.argv[1]==='resume')))}finally{await control.end()}"""
            def progress(action):
                return json.loads(subprocess.check_output(["node","--input-type=module","-e",script,action],cwd=ROOT))
            with patch.dict(os.environ,DATABASE_URL=db,TARGET=target,CONTROL=tmp,NAME=name,CORTEX_CORPUS=tmp):
                try:
                    subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,env=os.environ|{"DATABASE_URL":target},check=True)
                    live.execute("INSERT INTO ingest_runs(name,status,account,release,corpus_hash,manual_request) VALUES(%s,'ready','fixture','test','test',%s::jsonb)",(name,json.dumps(recipe)))
                    with psycopg.connect(target) as conn:
                        conn.execute("INSERT INTO chats(account,id,project,title,imported) SELECT 'fixture',i::text,'lab','sample',CASE WHEN i<79 THEN now() END FROM generate_series(0,79) i")
                    counts=progress("check")
                    self.assertEqual((counts["completed"],counts["remaining"]),(79,416))
                    progress("resume")
                    queued=json.loads(Path(tmp,"manual-request").read_bytes())
                    self.assertEqual(queued["sources"][0]["chatIds"],ids[79:])
                    catalog={"w11":(dict(kind="worker-codex",account="fixture",id="w11",label="W11",filter="",unavailable="",optIn=False,chats=[dict(id=k,project="lab") for k in ids]),("w11",))}
                    with psycopg.connect(target) as conn:
                        original=conn.execute("SELECT id,observed,imported FROM chats WHERE imported IS NOT NULL ORDER BY id").fetchall()
                    home=Path(tmp)
                    sessions=home/"sessions"
                    sessions.mkdir()
                    for cid in ids:
                        events=[dict(type="session_meta",payload=dict(id=cid,cwd="lab",thread_name="Test "+cid)),
                                dict(type="event_msg",payload=dict(type="user_message",message="Fixture observation "+cid))]
                        (sessions/("rollout-"+cid+".jsonl")).write_text("\n".join(map(json.dumps,events)))
                    with socket.socket() as sock:
                        sock.bind(("127.0.0.1",0))
                        port=sock.getsockname()[1]
                    url=f"http://127.0.0.1:{port}"
                    token=uuid4().hex
                    config=home/"worker.json"
                    config.write_text(json.dumps(dict(url=url,device="w11",pickerAccount="fixture",codexHome=tmp,checkpoint=str(home/"checkpoint"),feeds=[])))
                    env=os.environ|dict(PORT=str(port),HOST="127.0.0.1",WORKERS=json.dumps({"w11":{"accounts":["fixture"],"token":token}}),
                                        ADMIN_TOKEN=uuid4().hex,WORKER_TOKEN=token,CORTEX_NO_AUTH="0",CORTEX_LOG_FILE=str(home/"test.log"))
                    api=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    try:
                        for _ in range(100):
                            try:
                                with urlopen(url,timeout=1):break
                            except OSError:time.sleep(.1)
                        with patch.object(ingest,"catalog",return_value=catalog),patch.object(ingest,"run_indexes"),ThreadPoolExecutor(1) as executor:
                            runner=executor.submit(ingest.process_request,home,home)
                            for _ in range(100):
                                pending=live.execute("SELECT chat_ids FROM worker_chat_requests WHERE database_name=%s",(name,)).fetchone()
                                if pending or runner.done():break
                                time.sleep(.1)
                            if not pending:runner.result()
                            self.assertEqual(pending[0],ids[79:])
                            worker=subprocess.run(["node","src/worker.mjs",str(config),"--once"],cwd=ROOT,env=env,capture_output=True,text=True,timeout=180)
                            self.assertEqual(worker.returncode,0,worker.stderr[-2500:])
                            runner.result(timeout=15)
                        self.assertEqual(progress("check")["remaining"],0)
                        with psycopg.connect(target) as conn:
                            self.assertEqual(conn.execute("SELECT id,observed,imported FROM chats WHERE id=ANY(%s) ORDER BY id",(ids[:79],)).fetchall(),original)
                            self.assertEqual(conn.execute("SELECT count(DISTINCT id) FROM turns WHERE id=ANY(%s)",(ids[79:],)).fetchone()[0],416)
                    finally:
                        api.terminate()
                        api.wait()
                finally:
                    live.execute("DELETE FROM ingest_runs WHERE name=%s",(name,))
                    live.execute("DROP DATABASE "+name)

    def test_saved_retry_reuses_original_database(self):
        db=os.environ["TEST_DATABASE_URL"]
        name="ingest_"+uuid4().hex
        origin=str(uuid4())
        dsn=urlunsplit(urlsplit(db)._replace(path="/"+name))
        with psycopg.connect(db,autocommit=True) as live, patch.dict(os.environ,DATABASE_URL=db):
            subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
            live.execute("CREATE DATABASE "+name)
            try:
                live.execute("INSERT INTO ingest_runs(name,status,account,release,corpus_hash,manual_request) VALUES(%s,'ready','fixture','test','test',%s::jsonb)",(name,json.dumps({"id":origin})))
                choice=dict(id="repo",filter="",enableOnce=True,retryKeys=["repair.md"])
                job=dict(id=str(uuid4()),destination="new",name=name,reuse=True,rootId=origin,sources=[choice])
                source=dict(kind="github-repo",account="fixture",label="Repo",unavailable="",optIn=True,filter="")
                def check_import(target,meta,data,scope,home,bank,key,actual):
                    self.assertEqual(actual,dsn)
                    self.assertEqual(target.execute("SELECT current_database()").fetchone()[0],name)
                    self.assertEqual(meta["retryKeys"],["repair.md"])
                    self.assertEqual(live.execute("SELECT status FROM ingest_runs WHERE name=%s",(name,)).fetchone()[0],"loading")
                    return [dict(state="imported",item="repair.md")]
                with patch.object(ingest,"server"),patch.object(ingest,"import_one",side_effect=check_import):
                    ingest.execute(job,{"repo":(source,"7")},live,None,lambda *args:None,[])
                    self.assertEqual(live.execute("SELECT status,writer_hash FROM ingest_runs WHERE name=%s",(name,)).fetchone(),("ready",None))
                    with self.assertRaisesRegex(ValueError,"Original ingest database"):
                        ingest.execute(job|{"rootId":"replaced"},{"repo":(source,"7")},live,None,lambda *args:None,[])
            finally:
                live.execute("DELETE FROM ingest_runs WHERE name=%s",(name,))
                live.execute("DROP DATABASE "+name)

    def test_mixed_results_and_retry(self):
        db=os.environ["TEST_DATABASE_URL"]
        with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
            home=Path(tmp)
            control=home/"control"
            control.mkdir()
            sock.bind(("127.0.0.1",0))
            port=sock.getsockname()[1]
            sock.close()
            env=dict(DATABASE_URL=db,CORTEX_REPLAY_CONTROL=str(control),CORTEX_CORPUS=tmp,CORTEX_NO_AUTH="1",
                     WORKERS='{"w11":{"accounts":["mixed"]}}',PORT=str(port),HOST="127.0.0.1")
            sources={}
            def add(kind,label,data,**extra):
                m=dict(id=kind,kind=kind,label=label,account="mixed",optIn=False,unavailable="",filter="",**extra)
                sources[kind]=(m,data)
            add("saved-pdf","Damaged PDFs","pdf")
            add("saved-website","Good pages","website")
            add("worker-codex","Agent",("w11",),chats=[dict(id=k,project="lab",title=k) for k in ("blocked","offline")])
            calls=[]
            document_scopes=[]
            def native(*args,env):
                calls.append(args[1])
                if args[1]=="src/hindsight.mjs" and calls.count(args[1])==1:raise ValueError("Index temporarily offline")
                if args[1].endswith("manual-documents.mjs"):
                    document_scopes.append((args[3],json.loads(env.get("CORTEX_RETRY_ITEMS","null"))))
                    return json.loads(subprocess.check_output(args,cwd=ROOT,env=os.environ|env))
            with patch.dict(os.environ,env),patch.object(ingest,"catalog",return_value=sources),patch.object(ingest,"server",native),patch.object(ingest,"AGENT_WAIT_SECONDS",0):
                subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
                with psycopg.connect(db) as conn:
                    conn.execute("INSERT INTO projects(account,project,choice) VALUES('mixed','lab','include')")
                    conn.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('mixed','blocked','lab','excluded','skip')")
                    conn.execute("""INSERT INTO documents(account,id,title,url,kind,pages) VALUES
                    ('mixed','p','Damaged original',NULL,'pdf','[]'),
                    ('mixed','repair','Repairable page','broken','website','["Repairable observation."]'),
                    ('mixed','w','Valid page','https://example.test/note','website','["A durable experiment observation."]')""")
                ingest.save(control/"manual-sources.json",[m for m,_ in sources.values()])
                api=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT)
                try:
                    with sync_playwright() as pw:
                        browser=pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"))
                        page=browser.new_page()
                        origin=f"http://127.0.0.1:{port}"
                        for _ in range(100):
                            try:
                                if page.request.get(origin).ok:break
                            except Exception:pass
                            time.sleep(.1)
                        page.goto(origin+"/#ingest")
                        page.locator("#manual-ingest input[value=live]").check()
                        page.locator(".source").first.wait_for()
                        page.locator("#ingest-preset").select_option("all")
                        with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.status==202):
                            page.locator("#ingest-run").click()
                        ingest.process_request(home,control)
                        status=page.locator("#ingest-status")
                        expect(status).to_contain_text("Indexing incomplete",timeout=10000)
                        receipt=json.loads((control/"manual-status.json").read_text())["outcomes"]
                        self.assertEqual({r["state"] for r in receipt},{"imported","skipped","deferred","failed"},receipt)
                        report=page.locator("#ingest-outcomes")
                        for group,item in (("Imported","Valid page"),("Skipped","blocked"),("Deferred","Agent"),("Failed","Damaged original")):
                            section=report.locator("details").filter(has=page.locator("summary").filter(has_text=group+" ("))
                            section.locator("summary").click()
                            expect(section.locator("ul")).to_contain_text(item)
                        with psycopg.connect(db) as conn:
                            self.assertGreater(conn.execute("SELECT count(*) FROM documents WHERE account='mixed' AND kind='website' AND id<>'w'").fetchone()[0],0)
                        before=calls.count("src/ingestion/manual-documents.mjs")
                        with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.status==202):
                            page.locator("#retry-ingest-index").click()
                        ingest.process_request(home,control)
                        expect(status).to_contain_text("Index-only retry",timeout=10000)
                        self.assertEqual(calls.count("src/ingestion/manual-documents.mjs"),before)
                        expect(page.locator("#retry-ingest-index")).to_be_hidden()
                        with psycopg.connect(db) as conn:
                            conn.execute("UPDATE documents SET url='https://example.test/fixed' WHERE account='mixed' AND id='repair'")
                            conn.execute("UPDATE documents SET import_enabled=false WHERE account='mixed' AND id='p'")
                        old=page.request.get(origin+"/api/manual-ingest").json()["id"]
                        document_scopes.clear()
                        button=page.get_by_role("button",name="Retry failed or deferred items")
                        with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.status==202):
                            button.click()
                        ingest.process_request(home,control)
                        expect(status).to_contain_text("Completed with issues",timeout=10000)
                        latest=page.request.get(origin+"/api/manual-ingest").json()
                        self.assertCountEqual(document_scopes,[("website",["repair"])])
                        imported=[r for r in latest["outcomes"] if r["state"]=="imported"]
                        self.assertCountEqual([r["key"] for r in imported],["repair","w"])
                        self.assertFalse(any(r["state"]=="failed" for r in latest["outcomes"]))
                        self.assertEqual([r["item"] for r in latest["outcomes"] if r["state"]=="deferred"],["offline"])
                        self.assertEqual(page.request.post(origin+"/api/manual-ingest",data={"action":"retry-items","id":old}).status,409)
                        # Only the still-offline chat is eligible a second time.
                        document_scopes.clear()
                        with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.status==202):
                            button.click()
                        ingest.process_request(home,control)
                        self.assertEqual(document_scopes,[])
                        browser.close()
                finally:api.terminate();api.wait(timeout=10)
