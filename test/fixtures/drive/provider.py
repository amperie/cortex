import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit
import requests

fixture, script = sys.argv[1:3]
send = requests.Session.send

def local_send(self, prepared, **kwargs):
    url = urlsplit(prepared.url)
    assert url.hostname in {"oauth2.googleapis.com", "www.googleapis.com"}
    prepared.url = fixture + url.path + ("?" + url.query if url.query else "")
    return send(self, prepared, **kwargs)

requests.Session.send = local_send
sys.path.insert(0, str(Path(script).parent))
sys.argv = sys.argv[2:]
runpy.run_path(script, run_name="__main__")
