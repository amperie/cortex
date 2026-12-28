"""Browser-to-archive Drive tests. The provider is a loopback fixture."""
import base64
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import sync_playwright
import pgserver
import psycopg

ROOT = Path(__file__).resolve().parents[1]
SCOPE = "https://www.googleapis.com/auth/drive.readonly"
FOLDER = dict(id="folder", name="Lab notes", mimeType="application/vnd.google-apps.folder", version="1")
FILE = dict(id="report", name="Run report", mimeType="text/plain", version="1",
            parents=["folder"], capabilities={"canDownload": True})


class Provider(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, value):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(value if isinstance(value,bytes) else json.dumps(value).encode())

    def do_POST(self):
        form = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
        assert self.path == "/token" and form["client_secret"] == ["fixture-secret"]
        if form["grant_type"] == ["authorization_code"]:
            digest = hashlib.sha256(form["code_verifier"][0].encode()).digest()
            assert base64.urlsafe_b64encode(digest).decode().rstrip("=") == self.server.challenge
            assert form["code"] == ["fixture-code"]
        else:
            assert form["refresh_token"] == ["fixture-refresh"]
        self.reply(dict(access_token="fixture-access",refresh_token="fixture-refresh",expires_in=3600,scope=SCOPE,token_type="Bearer"))

    def do_GET(self):
        assert self.headers["Authorization"] == "Bearer fixture-access"
        path = urlsplit(self.path)
        params = parse_qs(path.query)
        if path.path.endswith("/files"):
            if "in parents" in params["q"][0]:
                self.reply({"files":[FILE]})
            else:
                self.reply({"files":[FOLDER]})
        elif path.path.endswith("/files/folder"):
            self.reply(FOLDER)
        elif path.path.endswith("/files/report"):
            self.reply(b"Run 42 achieved 97 percent accuracy." if "alt" in params else FILE)
        elif path.path.endswith("/startPageToken"):
            self.reply({"startPageToken":"checkpoint"})
        elif path.path.endswith("/changes"):
            if getattr(self.server,"fail_changes",False):
                self.send_error(503)
            else:
                self.reply({"changes":[],"newStartPageToken":"next-checkpoint"})
        else:
            self.send_error(404)


class DriveBrowser(unittest.TestCase):
    def test_connect_import_resume_disconnect(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = pgserver.get_server(Path(tmp)/"postgres")
            upstream = ThreadingHTTPServer(("127.0.0.1",0),Provider)
            threading.Thread(target=upstream.serve_forever,daemon=True).start()
            self.addCleanup(upstream.server_close)
            self.addCleanup(upstream.shutdown)
            with socket.socket() as sock:
                sock.bind(("127.0.0.1",0))
                port = sock.getsockname()[1]
            origin = f"http://127.0.0.1:{port}"
            admin = "drive-browser-test-administrator"
            env = dict(os.environ,DATABASE_URL=db.get_uri(),PORT=str(port),HOST="127.0.0.1",ADMIN_TOKEN=admin,WORKERS="{}",
                       CORTEX_DRIVE_PYTHON=sys.executable,CORTEX_OPEN_UI_ORIGIN=origin,CORTEX_LOG_FILE=str(Path(tmp)/"events.log"),
                       DRIVE_FIXTURE=f"http://127.0.0.1:{upstream.server_port}")
            cmd=[shutil.which("node"),"--import","./test/fixtures/drive/preload.mjs","src/server.mjs"]
            def launch():
                return subprocess.Popen(cmd,cwd=ROOT,env=env)
            proc=launch()
            try:
                with sync_playwright() as pw:
                    browser=pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"),headless=True)
                    page=browser.new_page()
                    for _ in range(100):
                        if proc.poll() is not None:
                            self.fail("Cortex failed to start")
                        try:
                            if page.request.get(origin+"/imports").ok: break
                        except Exception: pass
                        time.sleep(.1)
                    page.goto(origin+"/imports")
                    page.get_by_text("Set up Google sign-in",exact=True).wait_for()
                    self.assertEqual(page.request.get(origin+"/api/drive",headers={"x-cortex-database":"saved"}).status,403)
                    page.locator("#drive-config [name=clientId]").fill("fixture.apps.googleusercontent.com")
                    page.locator("#drive-config [name=secret]").fill("fixture-secret")
                    page.get_by_text("Save setup",exact=True).click()
                    page.locator("#drive-admin").fill(admin)
                    page.get_by_text("Save setup",exact=True).click()
                    captured={}
                    def authorize(route):
                        p=parse_qs(urlsplit(route.request.url).query)
                        self.assertEqual(p["scope"],[SCOPE])
                        upstream.challenge=p["code_challenge"][0]
                        cb=p["redirect_uri"][0]+"?"+urlencode(dict(code="fixture-code",state=p["state"][0]))
                        captured["callback"]=cb
                        self.assertEqual(pw.request.new_context().get(cb, max_redirects=0).status,400)
                        self.assertEqual(page.request.get(cb.replace(p["state"][0],"wrong-state"),max_redirects=0).status,400)
                        route.fulfill(status=302,headers={"location":cb},body="")
                    page.route("https://accounts.google.com/**",authorize)
                    page.get_by_text("Connect Google Drive",exact=True).click()
                    page.locator("#drive-folders option").first.wait_for(state="attached")
                    self.assertEqual(page.request.get(captured["callback"],max_redirects=0).status,400)
                    page.locator("#drive-account").fill("drive-test")
                    page.get_by_text("Import this folder",exact=True).click()
                    with psycopg.connect(db.get_uri(),autocommit=True) as conn:
                        def wait(query):
                            for _ in range(200):
                                row=conn.execute(query).fetchone()
                                if row and row[0]: return row[0]
                                time.sleep(.1)
                            self.fail(query)
                        self.assertEqual(wait("SELECT excerpt FROM hydrated_passages WHERE words @@ plainto_tsquery('simple','accuracy')"),"Run 42 achieved 97 percent accuracy.")
                        wait("SELECT checked FROM drive_connections")
                        self.assertNotIn("fixture-refresh",str(conn.execute("SELECT credential FROM drive_connections").fetchone()))
                        proc.terminate();proc.wait(timeout=10)
                        conn.execute("UPDATE drive_connections SET due=now()")
                        upstream.fail_changes=True
                        proc=launch()
                        wait("SELECT summary ? 'error' FROM drive_connections")
                        self.assertEqual(conn.execute("SELECT page_token FROM google_drive_cursor").fetchone()[0],"checkpoint")
                        page.reload()
                        page.locator("#drive-connections").get_by_text("Sync failed",exact=False).wait_for()
                        upstream.fail_changes=False
                        conn.execute("UPDATE drive_connections SET due=now()")
                        wait("SELECT page_token='next-checkpoint' FROM google_drive_cursor")
                        page.reload()
                        page.locator("#filters [name=kind]").select_option("google-drive")
                        page.locator("#filters button").click()
                        page.locator("#items").get_by_text("Run report",exact=True).wait_for()
                        self.assertNotIn("fixture-",page.request.get(origin+"/api/drive").text())
                        page.locator("#drive-access summary").click()
                        page.locator("#drive-admin").fill(admin)
                        page.on("dialog",lambda d:d.accept())
                        page.get_by_text("Disconnect",exact=True).click()
                        wait("SELECT credential IS NULL FROM drive_connections")
                        self.assertEqual(conn.execute("SELECT count(*) FROM archive_passages").fetchone()[0],1)
                    browser.close()
            finally:
                proc.terminate();proc.wait(timeout=10)
                db.cleanup()
