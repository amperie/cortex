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
from unittest.mock import patch

import psycopg
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"uat"))
import manual_ingest as ingest


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"),"requires disposable PostgreSQL")
class PartialImport(unittest.TestCase):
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
            def native(*args,env):
                calls.append(args[1])
                if args[1]=="src/hindsight.mjs" and calls.count(args[1])==1:raise ValueError("Index temporarily offline")
                if args[1].endswith("manual-documents.mjs"):
                    return json.loads(subprocess.check_output(args,cwd=ROOT,env=os.environ|env))
            with patch.dict(os.environ,env),patch.object(ingest,"catalog",return_value=sources),patch.object(ingest,"server",native),patch.object(ingest,"AGENT_WAIT_SECONDS",0):
                subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
                with psycopg.connect(db) as conn:
                    conn.execute("INSERT INTO projects(account,project,choice) VALUES('mixed','lab','include')")
                    conn.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('mixed','blocked','lab','excluded','skip')")
                    conn.execute("""INSERT INTO documents(account,id,title,url,kind,pages) VALUES
                    ('mixed','p','Damaged original',NULL,'pdf','[]'),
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
                        browser.close()
                finally:api.terminate();api.wait(timeout=10)
