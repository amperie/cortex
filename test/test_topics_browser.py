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
            def encode(text):
                vector=[0.0]*384
                if '"drift"' in text:
                    vector[:2]=[0.8,0.6]
                else:
                    vector[3 if "geology" in text else 4 if "optics" in text else 2 if "unrelated" in text else 0]=1.0
                return vector
            values=list(map(encode,body["texts"])) if "texts" in body else encode(body["text"])
            self.server.embedded+=len(body.get("texts",[None]))
            result={"model":"fixture-encoder","values":values}
        elif "For each indexed group independently" in json.dumps(body):
            self.server.batches+=1
            topics=[{"index":i,"name":f"Batch topic {i}","summary":"Shared observations."} for i in [1,0]]
            result={"choices":[{"message":{"content":json.dumps({"topics":topics})}}]}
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
            fake.batches=fake.calls=fake.embedded=0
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
                    for key,body in [('ops','I’ll merge the current branch into main, then push main.'),('12345678-1234-1234-1234-123456789abc','The calibration sensor drifted.'),('noise','unrelated budget discussion')]:
                        db.execute("INSERT INTO chats(account,id,project,title,choice) VALUES('demo',%s,'lab',%s,'include')",(key,key))
                        db.execute("INSERT INTO turns VALUES('demo',%s,'t','user',%s)",(key,body))
                        groups=[dict(label=body,citations=[dict(turn='t',start=0,end=len(body))])]
                        db.execute("INSERT INTO chat_research_digests(account,id,points,knowledge_groups) VALUES('demo',%s,'[]',%s)",(key,json.dumps(groups)))
                    db.execute("UPDATE chats SET feed_kind='chatgpt-export' WHERE id='12345678-1234-1234-1234-123456789abc'")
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
                        encoded=fake.embedded
                        self.assertEqual(encoded,3)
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
                        self.assertEqual(fake.embedded,encoded)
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
                        link=card.get_by_role("link",name="Open in ChatGPT")
                        self.assertEqual(link.get_attribute("href"),"https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc")
                        self.assertIn("noreferrer",link.get_attribute("rel"))
                        self.assertFalse(card.get_by_text("Open source passage",exact=True).is_visible())
                        card.get_by_text("Source passages (",exact=False).click()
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
                        db.execute("UPDATE llm_gpu_observation SET seen=now()")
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
                        db.execute("UPDATE llm_gpu_observation SET seen=now()")
                        for domain in ("geology","optics"):
                            for i in range(2):
                                key=f"{domain}-{i}"
                                db.execute("INSERT INTO documents(account,id,title,kind,pages) VALUES ('demo',%s,%s,'website',%s::jsonb)",
                                    (key,key,json.dumps([f"Experiment {i} with {domain} provided consistent evidence across three sample observations."])))
                        page.locator("#inspector-topics").click()
                        page.get_by_role("button",name="Discover topics").click()
                        card.get_by_text("Batch topic 1",exact=True).wait_for()
                        card.get_by_text("Batch topic 0",exact=True).wait_for()
                        self.assertEqual(fake.batches,1)
                        # Reproduce the large discovery without sending any evidence to a model.
                        def many(route):
                            data=route.request.post_data_json
                            if data.get("action") not in (None,"list","saved"):
                                route.continue_()
                                return
                            topics=[dict(id=str(i),name=f"Subject {i}",summary="Recorded observations",
                                members=[dict(id=f"{i}-{j}",source=f"chat:{j//2}",sourceLabel=f"Chat {j//2}",
                                    label="Finding",evidence=[dict(chat=str(j//2),excerpt="Original passage")])
                                    for j in range(6)]) for i in range(1146)]
                            route.fulfill(json=dict(background=True,saved=True,threshold=.38,topics=topics,items=6876,unclustered=0))
                        page.route("**/api/topics",many)
                        page.get_by_role("button",name="Discover topics").click()
                        page.get_by_text("Subject 0",exact=True).wait_for()
                        results=page.get_by_role("region",name="Discovered topics")
                        for width in (1440,390):
                            page.set_viewport_size(dict(width=width,height=800))
                            self.assertEqual(card.count(),30)
                            self.assertEqual(results.locator("option,blockquote").count(),0)
                            self.assertTrue(results.evaluate("e=>e.scrollHeight>e.clientHeight"))
                            if os.environ.get("CORTEX_SHOTS"):
                                page.screenshot(path=Path(os.environ["CORTEX_SHOTS"])/f"topic-list-{width}.png")
                            results.focus()
                            page.keyboard.press("End")
                            page.wait_for_function("(()=>{const e=document.querySelector('.topic-results');return e.scrollTop+e.clientHeight>=e.scrollHeight-1})()")
                            page.get_by_role("button",name="Next topics").click()
                            self.assertEqual(results.evaluate("e=>e.scrollTop"),0)
                            page.get_by_text("Subject 30",exact=True).wait_for()
                            page.get_by_role("button",name="Previous topics").click()
                        card.first.get_by_text("3 independent sources",exact=False).click()
                        card.first.locator("section").first.wait_for()
                        self.assertEqual(card.first.locator("section").count(),3)
                        self.assertFalse(card.first.locator("blockquote").first.is_visible())
                        card.first.get_by_text("Edit topic",exact=True).click()
                        card.first.get_by_label("Topic action").select_option("merge")
                        self.assertEqual(card.first.locator("select[aria-label='Merge with'] option").count(),1145)
                        browser.close()
            finally:
                if proc:proc.terminate();proc.wait(timeout=10)
                fake.shutdown();fake.server_close();server.cleanup()
