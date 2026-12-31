"""Resolve a pre-existing chat from a later worker inventory and open its citation in Explore."""
import os
import socket
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

import pgserver
import psycopg
from playwright.sync_api import sync_playwright, expect


class ExploreProvenance(unittest.TestCase):
    def test_existing_chat(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = pgserver.get_server(Path(tmp)/"pg")
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            origin = f"http://127.0.0.1:{port}"
            env = os.environ | dict(DATABASE_URL=db.get_uri(), PORT=str(port), HOST="127.0.0.1",
                                    CORTEX_NO_AUTH="1", WORKERS='{"w11":{"accounts":["demo"]}}',
                                    CORTEX_LOG_FILE=str(Path(tmp)/"server.log"))
            proc = subprocess.Popen(["node","src/server.mjs"], env=env)
            try:
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"))
                    page = browser.new_page()
                    for _ in range(100):
                        try:
                            if page.request.get(origin).ok: break
                        except Exception: pass
                        time.sleep(.1)
                    with psycopg.connect(db.get_uri()) as conn:
                        conn.execute("INSERT INTO chats(account,id,project,title,choice,feed_kind) VALUES('demo','thread','lab','Research notes','include','codex-local')")
                        conn.execute("INSERT INTO turns(account,id,turn,role,body) VALUES('demo','thread','turn-1','assistant','Measured drift in the detector.')")
                        conn.execute("""INSERT INTO documents(account,id,title,kind,pages,folder_source)
                            VALUES('demo','note','lab.md','file','["Particle readings"]','{"device":"w11","folder":"E:/Programming/md_files","path":"field/lab.md"}')""")
                    path = r"E:\Sessions\Research #1.jsonl"
                    res = page.request.post(origin+"/api/worker-picker",headers={"x-cortex-device":"w11"},data=dict(account="demo",chats=[dict(id="thread",title="Research notes",project="lab",archived=False,path=path)]))
                    self.assertTrue(res.ok, res.text())
                    page.goto(origin+"/#explore")
                    search = page.get_by_label("Search imported knowledge")
                    search.fill("drift")
                    search.press("Enter")
                    result=page.locator("#explore details").filter(has=page.locator("summary",has_text="Research notes")).first
                    result.locator("summary").first.click()
                    expect(result.get_by_text("w11 · "+path,exact=True)).to_be_visible()
                    link=result.get_by_role("link",name="Open fullText passage")
                    link.click()
                    expect(page.locator("#reader blockquote")).to_have_text("Measured drift in the detector.")
                    page.reload()
                    expect(page.locator("#reader blockquote")).to_have_text("Measured drift in the detector.")
                    expect(page.locator("#reader")).to_contain_text(path)
                    page.get_by_role("link",name="Show in conversation").click()
                    expect(page.locator("#reader mark")).to_have_text("Measured drift in the detector.")
                    page.locator("#close-reader").click()
                    search.fill("Particle")
                    search.press("Enter")
                    document=page.locator("#explore details").filter(has=page.locator("summary",has_text="lab.md")).first
                    document.locator("summary").first.click()
                    expect(document).to_contain_text("E:/Programming/md_files/field/lab.md")
                    document.get_by_role("link",name="Open fullText passage").click()
                    expect(page.locator("#reader blockquote")).to_have_text("Particle readings")
                    expect(page.locator("#reader")).to_contain_text("field/lab.md")
                    browser.close()
            finally:
                proc.terminate()
                proc.wait()
                db.cleanup()
