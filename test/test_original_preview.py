"""Exercise the production preview page against local original-file fixtures."""
import json
import os
import threading
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "src"


class PreviewTests(unittest.TestCase):
    def test_original_formats_and_database_scope(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=ROOT))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CORTEX_BROWSER"))
            page = browser.new_page()
            def show(name, data, locator, chat=False):
                page.goto("about:blank")
                seen = []
                def serve(route):
                    seen.append(route.request.headers.get("x-cortex-database"))
                    route.fulfill(body=data)
                page.route("**/api/*", serve)
                args = {"chat":"id"} if chat else {"documentId":"doc"}
                page.goto(f"http://127.0.0.1:{server.server_port}/original-viewer.html?database=ingest_fixture#"
                          + urlencode(dict(account="demo", name=name, **args)))
                page.locator(locator).first.wait_for()
                self.assertEqual(seen, ["ingest_fixture"])
                page.unroute("**/api/*")
            show("example.pdf", b"%PDF-1.4\n%%EOF", "iframe")
            show("example.ipynb", json.dumps({"cells":[{"cell_type":"code","source":["x = 1"]}]}), "#preview pre")
            self.assertEqual(page.locator("pre").inner_text(), "x = 1")
            show("source.html","<script>window.sourceExecuted=true</script>","#preview pre")
            self.assertIsNone(page.evaluate("window.sourceExecuted"))
            show("chat",json.dumps({"messages":[{"role":"user","body":"Hello","turn":"turn"}]}),"#preview pre",True)
            self.assertEqual(page.locator("pre").inner_text(),"Hello")
            with page.expect_download() as download:
                show("original.bin",b"\x00\xff","#download")
            self.assertEqual(download.value.suggested_filename,"original.bin")
            browser.close()
