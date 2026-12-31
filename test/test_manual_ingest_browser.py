"""Browser -> Cortex API -> manual host runner -> disposable PostgreSQL/pgvector."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.request import urlopen

import pgserver
import psycopg
from playwright.sync_api import sync_playwright
import yaml

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"uat"))
import manual_ingest


class Providers(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path=="/embed":
            reply={"values":[1]+[0]*383,"model":"fixture"}
        else:
            reply={"success":True,"async":False,"items_count":len(data["items"])}
        self.send_response(200);self.end_headers();self.wfile.write(json.dumps(reply).encode())


class ManualIngestBrowser(unittest.TestCase):
    def test_destinations(self):
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp);control=home/"replay-control";control.mkdir()
            pg=pgserver.get_server(home/"pg")
            providers=ThreadingHTTPServer(("127.0.0.1",0),Providers)
            thread=threading.Thread(target=providers.serve_forever,daemon=True);thread.start()
            ds=pg.get_uri();up=f"http://127.0.0.1:{providers.server_port}"
            with socket.socket() as sock:
                sock.bind(("127.0.0.1",0));origin=f"http://127.0.0.1:{sock.getsockname()[1]}"
            config=yaml.safe_load((ROOT/"config.yaml").read_text(encoding="utf8"))
            config.pop("deployment");config["settings"]={"CORTEX_REPLAY_CONTROL":str(control),"CORTEX_OPEN_UI_ORIGIN":origin,
                "CORTEX_HINDSIGHT_READ_ONLY":True,"CORTEX_EMBED_URL":up+"/embed","CORTEX_EMBED_REVISION":"fixture"}
            config["workerGrants"]={"fixture":{"accounts":["fixture"],"tokenEnv":"FIXTURE_WORKER"}}
            config["workers"]={"fixture":{"feeds":[{"account":"fixture","kind":"chatgpt-export","root":"/mnt/cortex-inbox/exports"}]}}
            exports=home/"inbox/exports";exports.mkdir(parents=True)
            (exports/"conversations.json").write_text(json.dumps([{"id":cid,"title":cid,"project_uuid":"fixture-project",
                "mapping":{"answer":{"message":{"id":"m1","author":{"role":"assistant"},"content":{"parts":["ChatGPT export test."]}}}}}
                for cid in ("keep-export","skip-export")]))
            config["workers"]["fixture"]["feeds"].append({"account":"fixture","kind":"codex-local","root":"/mnt/cortex-inbox/chats"})
            chats=home/"inbox/chats";chats.mkdir(parents=True)
            for cid in ("approved-fixture","excluded-fixture"):
                rows=[{"type":"session_meta","payload":{"id":cid,"cwd":"fixture-project","thread_name":cid}},
                      {"type":"event_msg","payload":{"type":"agent_message","message":"A disposable acceptance-test result."}}]
                (chats/("rollout-"+cid+".jsonl")).write_text("\n".join(map(json.dumps,rows)))
            config["personalDrive"]["mountPath"]=str(home/"w11-drive")
            (home/"config.yaml").write_text(yaml.safe_dump(config))
            (home/"app.yaml").write_text(yaml.safe_dump({"services":{"worker":{"environment":{"CORTEX_WORKER_ID":"fixture"},"volumes":["./inbox:/mnt/cortex-inbox:ro"]}}}))
            root=home/"drive-sources";(root/"blobs").mkdir(parents=True)
            for folder in ("notes","other-notes"):
                notes=home/"inbox"/folder;notes.mkdir(parents=True)
                (notes/"report.md").write_text("Durable finding from "+folder)
            items=[]
            for folder in ("selected","excluded"):
                body=f"Experiment finding from {folder}".encode();sha=hashlib.sha256(body).hexdigest()
                (root/"blobs"/sha).write_bytes(body)
                items.append({"path":folder+"/report.md","sha256":sha,"state":"archived"})
            (root/"manifest.json").write_text(json.dumps({"account":"fixture-drive","items":items}))
            personal=home/"w11-drive"
            lib=config["personalDrive"]["readingFolder"]
            owner=config["personalDrive"]["owner"]
            reading_body=b"Personal reading source fixture."
            reading_sha=hashlib.sha256(reading_body).hexdigest()
            for folder in (lib+"/Books",lib+"/Flight Reading","Projects/Private"):
                (personal/folder).mkdir(parents=True)
            (personal/lib/"Books"/"paper.md").write_bytes(reading_body)
            (personal/lib/"Flight Reading"/"skip.md").write_bytes(b"excluded reading file")
            (personal/"Projects/Private/skip.md").write_bytes(b"excluded project")
            env=dict(DATABASE_URL=ds,CORTEX_PROVISION_DSN=ds,CORTEX_CONFIG=str(home/"config.yaml"),CORTEX_CORPUS=str(home/"corpus"),
                     CORTEX_CORPUS_ACCOUNT="fixture",CORTEX_EMBED_REVISION="fixture",HINDSIGHT_URL=up,ADMIN_TOKEN="manual-ingest-e2e-administrator",
                     WORKERS="{}",FIXTURE_WORKER="fixture-only-worker-token-for-browser-test",CORTEX_API_URL=origin,PORT=origin.rsplit(":",1)[1],HOST="127.0.0.1")
            def native(*args,env):subprocess.run(list(args),cwd=ROOT,env=os.environ|env,check=True)
            def native_worker(tmp,root,credential,key):
                path=Path(tmp)/"worker.json";conf=json.loads(path.read_bytes())
                conf["feeds"][0]["root"]=str(root);conf["checkpoint"]=str(Path(tmp)/"checkpoint.json")
                path.write_text(json.dumps(conf))
                native("node","src/worker.mjs",str(path),"--once",env={"WORKER_TOKEN":credential,"CORTEX_RUN_KEY":key})
            proc=None
            try:
                with patch.dict(os.environ,env),patch.object(manual_ingest,"server",native),patch.object(manual_ingest,"run_worker",native_worker):
                    proc=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT)
                    for _ in range(100):
                        try:
                            with urlopen(origin,timeout=1):break
                        except OSError:
                            if proc.poll() is not None:raise RuntimeError("Test server exited")
                            time.sleep(.1)
                    with psycopg.connect(ds) as db:
                        db.execute((ROOT/"deploy/passage-embeddings.sql").read_text())
                        db.execute("INSERT INTO watched_folders(device,account,kind,folder,enabled,origin) VALUES('fixture','fixture','markdown','notes',true,'fixture'),('fixture','fixture','markdown','other-notes',true,'fixture')")
                        db.execute("INSERT INTO projects VALUES('fixture','fixture-project','include')")
                        db.execute("INSERT INTO research_import_profiles VALUES('fixture','fixture-project','full')")
                        db.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('fixture','excluded-fixture','fixture-project','excluded','skip')")
                    with sync_playwright() as pw:
                        browser=pw.chromium.launch(executable_path=os.environ.get("CORTEX_BROWSER"),headless=True)
                        page=browser.new_page()
                        page.goto(origin+"/#ingest");page.locator("#ingest-refresh").click()
                        manual_ingest.process_request(home,control)
                        choice=page.locator("#ingest-sources input[type=checkbox]:enabled")
                        choice.first.wait_for()
                        editor=page.locator("#workspace-name")
                        editor.locator("select").select_option("fixture")
                        editor.get_by_label("Display name").fill("Lab workspace")
                        editor.get_by_role("button",name="Save name").click()
                        editor.get_by_text("Workspace name saved").wait_for()
                        page.reload()
                        editor.locator("option",has_text="Lab workspace").wait_for(state="attached")
                        editor.locator("select").select_option("fixture")
                        self.assertEqual(editor.get_by_label("Display name").input_value(),"Lab workspace")
                        self.assertEqual(page.locator("#inspector-account option[value=fixture]").text_content(),"Lab workspace")
                        books=page.locator("#drive-picker").get_by_role("checkbox",name="Books",exact=True)
                        self.assertEqual(page.locator("#ingest-sources input:checked").count(),0)
                        self.assertEqual(page.get_by_text("Frozen chats",exact=False).count(),0)
                        page.locator("#drive-picker div").filter(has_text="Projects").get_by_role("button").click()
                        self.assertFalse(page.get_by_role("checkbox",name="Private",exact=True).is_checked())
                        page.get_by_role("button",name="Up one folder").click()
                        page.locator("#drive-picker div").filter(has_text=lib).get_by_role("button").click()
                        page.locator("#ingest-preset").select_option("all")
                        for summary in page.get_by_text("Choose conversations",exact=True).all():summary.click()
                        page.get_by_role("checkbox",name="excluded-fixture ·",exact=False).uncheck()
                        page.get_by_role("checkbox",name="skip-export ·",exact=False).uncheck()
                        books.check()
                        self.assertFalse((root/"blobs"/reading_sha).exists())
                        page.get_by_role("checkbox",name="other-notes ·").uncheck()
                        for name in ("ingest_manual_e2e",""):
                            if name:page.locator('[name=databaseName]').fill(name)
                            else:page.locator('#manual-ingest input[value=live]').check()
                            self.assertEqual(page.get_by_text("fixture-drive",exact=True).count(),0)
                            if name:
                                with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.request.method=="POST"):
                                    page.locator("#ingest-check").click()
                                manual_ingest.process_request(home,control)
                                page.wait_for_function("document.querySelector('#ingest-status').textContent.includes('Checks completed')")
                                with psycopg.connect(ds) as db:
                                    self.assertFalse(db.execute("SELECT 1 FROM pg_database WHERE datname=%s",(name,)).fetchone())
                            with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.request.method=="POST") as req:
                                page.locator("#ingest-run").click()
                            self.assertEqual(req.value.status,202)
                            manual_ingest.process_request(home,control)
                            page.wait_for_function("document.querySelector('#ingest-status').textContent.includes('Completed')")
                            with psycopg.connect(ds,**({"dbname":name} if name else {})) as db:
                                self.assertEqual(db.execute("SELECT pages->>0 FROM documents WHERE kind='google-drive' AND jsonb_array_length(pages)>0 ORDER BY 1").fetchall(),[("Personal reading source fixture.",)])
                                self.assertEqual(db.execute("SELECT drive->>'owner',drive->>'path' FROM documents WHERE drive->>'sha256'=%s",(reading_sha,)).fetchone(),(owner,lib+"/Books/paper.md"))
                                self.assertEqual((root/"blobs"/reading_sha).read_bytes(),reading_body)
                                for skipped in (b"excluded reading file",b"excluded project"):
                                    self.assertFalse((root/"blobs"/hashlib.sha256(skipped).hexdigest()).exists())
                                self.assertEqual(db.execute("SELECT pages->>0 FROM documents WHERE kind='markdown'").fetchall(),[("Durable finding from notes",)])
                                self.assertEqual(db.execute("SELECT DISTINCT id FROM turns ORDER BY id").fetchall(),[("approved-fixture",),("keep-export",)])
                                self.assertGreater(db.execute("SELECT count(*) FROM passage_embeddings").fetchone()[0],0)
                                self.assertGreater(db.execute("SELECT count(*) FROM hindsight_passage_receipts WHERE ready").fetchone()[0],0)
                            if name:
                                with psycopg.connect(ds) as db:
                                    self.assertEqual(db.execute("SELECT count(*) FROM documents").fetchone()[0],0)
                                    self.assertEqual(db.execute("SELECT status FROM ingest_runs WHERE name=%s",(name,)).fetchone()[0],"ready")
                        browser.close()
            finally:
                if proc:proc.terminate();proc.wait()
                providers.shutdown();providers.server_close()
                pg.cleanup()
