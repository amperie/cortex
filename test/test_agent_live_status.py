"""Real browser, API, PostgreSQL and managed worker. Gate policy reads to observe each phase."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "requires disposable PostgreSQL")
class AgentStatus(unittest.TestCase):
    def test_upload_status(self):
        gate = threading.Event()
        fail = threading.Event()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"

        class WorkerProxy(BaseHTTPRequestHandler):
            def log_message(self, *args): pass

            def do_POST(self):
                data = self.rfile.read(int(self.headers["Content-Length"]))
                if self.path == "/api/policy" and not json.loads(data).get("ack"):
                    gate.wait(20)
                    if fail.is_set():
                        self.send_error(503)
                        return
                req = Request(origin + self.path, data=data, headers={"Content-Type": "application/json", "x-cortex-device": "w11"})
                with urlopen(req, timeout=40) as response:
                    body = response.read()
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

        proxy = ThreadingHTTPServer(("127.0.0.1", 0), WorkerProxy)
        threading.Thread(target=proxy.serve_forever, daemon=True).start()
        self.addCleanup(proxy.server_close)
        self.addCleanup(proxy.shutdown)
        env = dict(os.environ, DATABASE_URL=os.environ["TEST_DATABASE_URL"], PORT=str(port), HOST="127.0.0.1",
                   CORTEX_NO_AUTH="1", WORKERS=json.dumps({"w11": {"accounts": ["fixture"]}}))
        subprocess.run(["node","src/migrate.mjs"], env=env, cwd=ROOT, check=True)
        def launch(args, environment):
            p = subprocess.Popen(["node", *args], cwd=ROOT, env=environment)
            self.addCleanup(lambda: (p.terminate(), p.wait(timeout=10)) if p.poll() is None else None)
        launch(["src/server.mjs"], env)
        with tempfile.TemporaryDirectory() as td, sync_playwright() as pw:
            folder = Path(td)
            browser = pw.chromium.launch(executable_path=os.environ.get("CORTEX_BROWSER"))
            page = browser.new_page()
            for _ in range(80):
                try:
                    if page.request.get(origin).ok: break
                except Exception: pass
                time.sleep(.1)
            page.goto(origin + "/#ingest")
            upload = page.locator("#agent-upload-now")
            status = page.locator("#agent-live-status")
            expect(status).to_contain_text("Idle")
            upload.click()
            expect(status).to_contain_text("Queued")
            config = dict(managed=True, device="w11", pickerAccount="fixture", pickerEnabled=False,
                          feeds=[{"account":"fixture","settingsOnly":True}], url=f"http://127.0.0.1:{proxy.server_port}",
                          checkpoint=str(folder/"checkpoint"), inboxRoot=td, pollSeconds=5)
            (folder/"worker.json").write_text(json.dumps(config))
            launch(["src/worker.mjs", str(folder/"worker.json")], dict(env,CORTEX_AGENT_STATUS_DIR=td))
            expect(status).to_contain_text("Scanning",timeout=12000)
            gate.set()
            expect(status).to_contain_text("Finished",timeout=12000)
            success = status.inner_text().split("Last successful sync: ")[1]
            self.assertNotEqual(success,"none reported")
            gate.clear()
            fail.set()
            upload.click()
            expect(status).to_contain_text("Scanning",timeout=16000)
            gate.set()
            expect(status).to_contain_text("Failed",timeout=12000)
            self.assertTrue(status.inner_text().endswith(success))
            page.reload()
            expect(status).to_contain_text("Failed")
            browser.close()
