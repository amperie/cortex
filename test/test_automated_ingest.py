"""Native browser, scheduler, API, workstation worker and PostgreSQL acceptance test."""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

import psycopg
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"uat"))
import automated_ingest as scheduler
import manual_ingest as ingest


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"),"requires disposable PostgreSQL")
class AutomatedIngest(unittest.TestCase):
    def test_schedule(self):
        db=os.environ["TEST_DATABASE_URL"]
        account="auto-"+uuid4().hex
        with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
            home=Path(tmp);control=home/"control";control.mkdir()
            sessions=home/"sessions";sessions.mkdir()
            notes=home/"notes";notes.mkdir();(notes/"finding.md").write_text("A durable result.")
            sock.bind(("127.0.0.1",0));port=sock.getsockname()[1];sock.close()
            url=f"http://127.0.0.1:{port}"
            env=dict(DATABASE_URL=db,CORTEX_REPLAY_CONTROL=str(control),CORTEX_CORPUS=tmp,PORT=str(port),CORTEX_NO_AUTH="1",
                     WORKERS=json.dumps({"w11":{"accounts":[account,"another-workspace"]}}),CORTEX_LOG_FILE=str(home/"test.log"))
            chats=[]
            def add(cid,project):
                chats.append(dict(id=cid,title=cid,project=project or "Unassigned",archived=False))
                info=dict(id=cid,thread_name=cid)
                if project:info["cwd"]=project
                events=[dict(type="session_meta",payload=info),dict(type="event_msg",payload=dict(type="user_message",message="Experiment "+cid))]
                (sessions/("rollout-"+cid+".jsonl")).write_text("\n".join(map(json.dumps,events)))
            add("allowed","project");add("blocked","project");add("private","excluded")
            library=dict(id="library",kind="worker-codex",label="Windows chats",account=account,optIn=False,filter="",unavailable="",chats=chats)
            website=dict(id="websites",kind="saved-website",label="Imported websites",account=account,optIn=False,filter="Title contains",unavailable="")
            sources={"library":(library,("w11",)),"websites":(website,"website")}
            def native(*args,env):
                return json.loads(subprocess.check_output(args,cwd=ROOT,env=os.environ|env))
            conf=home/"agent.json"
            conf.write_text(json.dumps(dict(url=url,device="w11",pickerAccount=account,codexHome=tmp,inboxRoot=tmp,inboxAccounts=[account],checkpoint=str(home/"checkpoint"),feeds=[])))
            def worker():
                child=subprocess.run(["node","src/worker.mjs",str(conf),"--once"],cwd=ROOT,timeout=30,capture_output=True,text=True)
                self.assertEqual(child.returncode,0,child.stderr)
            with patch.dict(os.environ,env),psycopg.connect(db,autocommit=True) as conn:
                subprocess.run(["node","src/migrate.mjs"],cwd=ROOT,check=True)
                conn.execute("INSERT INTO chats(account,id,title,project,choice) VALUES(%s,'blocked','blocked','project','skip')",(account,))
                conn.execute("INSERT INTO projects(account,project,choice) VALUES(%s,'excluded','skip')",(account,))
                fid=conn.execute("INSERT INTO watched_folders(device,account,kind,folder,enabled) VALUES('w11',%s,'markdown','notes',true) RETURNING id",(account,)).fetchone()[0]
                for title in ("keep","omit"):
                    conn.execute("INSERT INTO documents(account,id,title,url,kind,pages) VALUES(%s,%s,%s,%s,'website',%s::jsonb)",(account,title,title,"https://example.test/"+title,json.dumps([title])))
                ingest.save(control/"manual-sources.json",[library,website])
                api=subprocess.Popen(["node","src/server.mjs"],cwd=ROOT)
                try:
                    with sync_playwright() as pw,patch.object(ingest,"catalog",return_value=sources),patch.object(ingest,"server",side_effect=native),patch.object(ingest,"run_indexes"),patch.object(ingest,"AGENT_WAIT_SECONDS",15):
                        browser=pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"));page=browser.new_page();page.set_default_timeout(8000)
                        page.on("pageerror",lambda exc:print("Browser error:",exc,flush=True))
                        for _ in range(100):
                            try:
                                if page.request.get(url).ok:break
                            except Exception:pass
                            time.sleep(.1)
                        page.goto(url+"/#ingest")
                        form=page.locator("#auto-ingest")
                        ws=form.get_by_label("Workspace",exact=True)
                        ws.select_option(account)
                        freq=form.get_by_label("Run every")
                        self.assertEqual(freq.locator("option").evaluate_all("(a)=>a.map(e=>Number(e.value))"),[15,60,720,1440,10080])
                        freq.select_option("720");form.get_by_role("switch").check()
                        form.locator("summary").filter(has_text="Watched Markdown folders").click()
                        form.get_by_label("All current and future watched markdown folders",exact=True).check()
                        form.locator("summary").filter(has_text="Saved websites").click()
                        form.get_by_label("Imported websites",exact=True).check()
                        form.get_by_label("Title contains (optional)").fill("keep")
                        ws.select_option("another-workspace");expect(form.get_by_role("switch")).not_to_be_checked()
                        ws.select_option(account);expect(form.get_by_role("switch")).to_be_checked()
                        self.assertEqual(freq.input_value(),"720")
                        def save():
                            with page.expect_response(lambda r:r.url.endswith("/api/manual-ingest") and r.request.method=="POST" and r.request.post_data_json.get("action")=="save-schedule") as resp:
                                form.get_by_role("button",name="Save schedule").click()
                            self.assertEqual(resp.value.status,200,resp.value.text())
                        save()
                        expect(form.locator(".auto-status")).to_contain_text("Next run")
                        page.reload();ws.select_option(account);expect(form.get_by_role("switch")).to_be_checked()
                        self.assertEqual(freq.input_value(),"720")
                        # Both the chat and these folders appear after the schedule was saved.
                        add("future",None)
                        for folder,kind in [("more","markdown"),("exports","claude-export")]:
                            (home/folder).mkdir()
                            conn.execute("INSERT INTO watched_folders(device,account,kind,folder,enabled) VALUES('w11',%s,%s,%s,true)",(account,kind,folder))
                        (home/"more"/"later.md").write_text("New research notes")
                        (home/"exports"/"conversations.json").write_text(json.dumps([dict(uuid="exported",name="exported",chat_messages=[dict(uuid="turn",sender="human",text="An observation")])]))
                        before=conn.execute("SELECT next_run FROM ingest_schedules WHERE account=%s",(account,)).fetchone()
                        save()
                        self.assertEqual(before,conn.execute("SELECT next_run FROM ingest_schedules WHERE account=%s",(account,)).fetchone())
                        def post(body):
                            return page.request.post(url+"/api/manual-ingest",data=dict(action="save-schedule",enabled=True,minutes=15,allChats=False,groups=[],**body))
                        self.assertEqual(post(dict(account=account,revision=0,sources=[])).status,409)
                        self.assertEqual(post(dict(account="another-workspace",revision=0,sources=[dict(id="library")])).status,400)
                        conn.execute("UPDATE live_ingest_gate SET phase='paused'")
                        scheduler.run_due(home,control)
                        self.assertIsNone(conn.execute("SELECT last_run FROM ingest_schedules WHERE account=%s",(account,)).fetchone()[0])
                        conn.execute("UPDATE live_ingest_gate SET phase='active'")
                        def due(ids):
                            with ThreadPoolExecutor(1) as pool:
                                task=pool.submit(scheduler.run_due,home,control)
                                for _ in range(120):
                                    job=conn.execute("SELECT chat_ids FROM worker_chat_requests WHERE account=%s AND outcome IS NULL",(account,)).fetchone()
                                    if job or task.done():break
                                    time.sleep(.1)
                                if not job:task.result()
                                self.assertCountEqual(job[0],ids)
                                worker();task.result(timeout=20)
                        due(["allowed","future"])
                        self.assertEqual(conn.execute("SELECT id,choice FROM chats WHERE account=%s AND imported IS NOT NULL ORDER BY id",(account,)).fetchall(),[("allowed",None),("exported",None),("future",None)])
                        self.assertEqual(conn.execute("SELECT title FROM documents WHERE account=%s AND kind='markdown' ORDER BY title",(account,)).fetchall(),[("finding.md",),("later.md",)])
                        self.assertIsNone(conn.execute("SELECT scheduled_scan FROM watched_folders WHERE id=%s",(fid,)).fetchone()[0])
                        self.assertEqual(conn.execute("SELECT title FROM documents WHERE account=%s AND kind='website' AND id NOT IN ('omit','keep')",(account,)).fetchall(),[("keep",)])
                        read=lambda:conn.execute("SELECT last_run,next_run,status FROM ingest_schedules WHERE account=%s",(account,)).fetchone()
                        last,nxt,status=read();self.assertIn("Completed",status)
                        self.assertAlmostEqual((nxt-last).total_seconds(),720*60,delta=30)
                        scheduler.run_due(home,control);self.assertEqual(read()[0],last)
                        ws.select_option("another-workspace");expect(form.get_by_role("switch")).not_to_be_checked()
                        ws.select_option(account);form.get_by_role("switch").uncheck()
                        form.locator("summary").filter(has_text="Workstation chat libraries").click()
                        form.get_by_label("Windows chats",exact=True).check()
                        form.get_by_label("Chats from Windows chats").select_option("some")
                        form.get_by_label("allowed · project",exact=True).check()
                        freq.select_option("15");save()
                        due(["allowed"])
                        form.get_by_label("Enable scheduled imports").uncheck();save()
                        scheduler.run_due(home,control);self.assertIsNone(read()[1])
                        browser.close()
                finally:api.terminate();api.wait(timeout=10)
