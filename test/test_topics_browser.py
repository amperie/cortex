"""Topics acceptance: browser -> real Cortex/PostgreSQL -> controlled encoder/LLM -> exact originals."""
import yaml
import json
import os
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import uuid4

import pgserver
import psycopg
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]


class Model(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path=="/embed":
            vector=[0.0]*384
            if '"drift"' in body["text"]:
                vector[:2]=[0.8,0.6]
            else:
                vector[2 if "unrelated" in body["text"] else 0]=1.0
            result={"model":"fixture-encoder","values":vector}
        elif "Name this provisional topic" in json.dumps(body):
            self.server.calls+=1
            result={"choices":[{"message":{"content":json.dumps({"name":"Sensor drift measurements",
                      "summary":"Both records describe observed drift in the sensor calibration."})}}]}
        else:
            # Background classification shares this fixture's model endpoint.
            result={"choices":[{"message":{"content":"{}"}}]}
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


class TopicsBrowser(unittest.TestCase):
    def test_cross_source_topic_and_withdrawal(self):
        with tempfile.TemporaryDirectory() as tmp:
            server=pgserver.get_server(Path(tmp)/"db")
            fake=ThreadingHTTPServer(("127.0.0.1",0),Model)
            fake.calls=0
            threading.Thread(target=fake.serve_forever,daemon=True).start()
            proc=None
            try:
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1",0))
                    port=sock.getsockname()[1]
                origin=f"http://127.0.0.1:{port}"
                model=f"http://127.0.0.1:{fake.server_port}"
                env=dict(os.environ,DATABASE_URL=server.get_uri(),PORT=str(port),HOST="127.0.0.1",WORKERS="{}",
                    ADMIN_TOKEN="fixture-administrator-password",CORTEX_OPEN_UI_ORIGIN=origin,CORTEX_LLM_CONFIG="config.yaml",
                    CORTEX_EMBED_REVISION="fixture-encoder",CORTEX_EMBED_URL=model+"/embed",CORTEX_LEASED_CHAT_URL=model+"/chat",
                    CORTEX_LOG_FILE=str(Path(tmp)/"log"))
                subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,env=env,check=True)
                config=yaml.safe_load((ROOT/"config.yaml").read_text())
                gpu=config["gpu"]
                with psycopg.connect(server.get_uri(),autocommit=True) as db:
                    db.execute("INSERT INTO llm_gpu_control(gpu_uuid,desired_enabled) VALUES(%s,true)",(gpu,))
                    db.execute("INSERT INTO llm_gpu_leases VALUES(%s,0,%s,now()+interval '5 minutes',true)",(gpu,uuid4()))
                    db.execute("INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active) VALUES(%s,0,'Ready',%s,'fixture',1,0,0)",(gpu,config["routes"]["local"]["model"]))
                    db.execute("INSERT INTO projects(account,project,choice) VALUES('demo','lab','include'),('demo','bench','include')")
                    # Short files exercise graph construction without adding a topic candidate.
                    for ident,kind,source in [
                        ('repo','github',dict(repo='7',project='org/sensors',commit='a'*40,path='src/main.py',origin='GitHub')),
                        ('notes','markdown',dict(folderId='local',folder='Notes',hierarchy=['lab']))]:
                        db.execute("""INSERT INTO documents(account,id,kind,title,pages,folder_source)
                          VALUES ('demo',%s,%s,%s,'["short"]',%s)""",(ident,kind,ident,json.dumps(dict(source,present=True))))
                    for key,body in [('chat','The calibration sensor drifted.'),('noise','unrelated budget discussion')]:
                        db.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('demo',%s,'lab',%s,'include')",(key,key))
                        db.execute("INSERT INTO turns VALUES('demo',%s,'t','user',%s)",(key,body))
                        groups=[dict(label=body,citations=[dict(turn='t',start=0,end=len(body))])]
                        db.execute("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES('demo',%s,'[]',%s)",(key,json.dumps(groups)))
                    db.execute("SELECT set_config('cortex.account','demo',false),set_config('cortex.project','bench',false)")
                    db.execute("INSERT INTO source_records(account,project,source,native_id) VALUES('demo','bench','mlflow-runs','run-7')")
                    version=db.execute("""INSERT INTO source_versions(account,project,source,native_id,content_hash,payload)
                        VALUES('demo','bench','mlflow-runs','run-7','fixture','{"title":"Sensor calibration","kind":"run","drift":0.03}') RETURNING version""").fetchone()[0]
                    db.execute("UPDATE source_records SET current_version=%s",(version,))
                    db.execute("INSERT INTO source_changes(account,project,version) VALUES('demo','bench',%s)",(version,))
                    proc=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT,env=env)
                    with sync_playwright() as pw:
                        browser=pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"))
                        page=browser.new_page()
                        for _ in range(100):
                            try:
                                if page.request.get(origin).ok:break
                            except Exception:pass
                            time.sleep(.1)
                        page.goto(origin+"/#explore")
                        page.locator("#inspector-topics").click()
                        page.get_by_role("button",name="Discover topics").click()
                        card=page.locator("#topic-cards article")
                        card.get_by_text("Sensor drift measurements",exact=True).wait_for()
                        self.assertEqual(card.count(),1)
                        self.assertIn("Both records",card.locator("p").first.inner_text())
                        proc.terminate();proc.wait(timeout=10)
                        proc=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT,env=env)
                        for _ in range(100):
                            try:
                                if page.request.get(origin).ok:break
                            except Exception:pass
                            time.sleep(.1)
                        page.reload()
                        card.get_by_text("Sensor drift measurements",exact=True).wait_for()
                        self.assertEqual(fake.calls,1)
                        graph=page.evaluate("""async()=>await (await fetch('/api/inspect',{method:'POST',
                          headers:{'Content-Type':'application/json'},body:JSON.stringify({account:'demo',view:'graph'})})).json()""")
                        topic=next(r for r in graph['records'] if r['location']=='topic_discoveries')
                        edges={(e['subject'],e['object']) for e in graph['links'] if e['predicate']=='contains'}
                        self.assertIn(('folder:github:7/src','doc:repo'),edges)
                        self.assertIn(('folder:local/lab','doc:notes'),edges)
                        linked=[e['object'] for e in graph['links'] if e['subject']==topic['id']]
                        self.assertEqual(len(linked),2)
                        self.assertTrue(any(i.startswith('knowledge:') for i in linked))
                        threshold=page.get_by_role("slider",name="Similarity threshold")
                        def adjust(n):
                            threshold.evaluate("(s,n)=>{s.value=n;s.dispatchEvent(new Event('input'));s.dispatchEvent(new Event('change'))}",n)
                        adjust("0.90")
                        page.locator("#inspector-status").get_by_text("0 topics",exact=False).wait_for()
                        self.assertEqual(card.count(),0)
                        page.reload()
                        page.locator("#inspector-topics").click()
                        page.wait_for_function("document.querySelector('#inspector-plot output')?.textContent==='0.90'")
                        adjust("0.62")
                        card.get_by_text("Sensor drift measurements",exact=True).wait_for()
                        self.assertEqual(fake.calls,1)
                        card.get_by_text("2 independent sources",exact=False).click()
                        card.get_by_text("Open source version",exact=True).click()
                        card.locator("blockquote pre").get_by_text("0.03",exact=False).wait_for()
                        card.get_by_text("Open source passage",exact=True).click()
                        self.assertIn("sensor drifted",page.locator("#reader [data-citation=true]").inner_text())
                        page.locator("#close-reader").click()
                        card.get_by_text("Edit topic",exact=True).click()
                        card.get_by_label("Topic name").fill("Calibration drift")
                        card.get_by_text("Save topic edit").click()
                        card.get_by_text("Calibration drift",exact=True).wait_for()
                        self.assertEqual(fake.calls,1)
                        db.execute("UPDATE source_records SET visible=false")
                        page.get_by_role("button",name="Discover topics").click()
                        page.locator("#inspector-status").get_by_text("0 topics",exact=False).wait_for()
                        self.assertEqual(card.count(),0)
                        db.execute("""INSERT INTO documents(account,id,title,kind,pages) VALUES
                          ('demo','lab-report','Validation report','website','["Independent measurements confirmed consistent calibration effects across the sample set."]'),
                          ('demo','drift-note','Calibration notebook','website',%s::jsonb)""",
                          (json.dumps(["Repeated calibration confirmed sensor drift across the held-out validation readings."]),))
                        page.get_by_role("button",name="Discover topics").click()
                        card.get_by_text("Sensor drift measurements",exact=True).wait_for()
                        page.reload()
                        card.get_by_text("Sensor drift measurements",exact=True).wait_for()
                        card.get_by_text("2 independent sources",exact=False).click()
                        card.get_by_role("button",name="Calibration notebook").click()
                        page.locator("#inspector-details h2").get_by_text("Calibration notebook").wait_for()
                        page.locator("#inspector-details button").filter(has_text="has topic member").click()
                        self.assertIn("Calibration notebook",page.locator("#inspector-details").inner_text())
                        browser.close()
            finally:
                if proc:proc.terminate();proc.wait(timeout=10)
                fake.shutdown();fake.server_close();server.cleanup()
