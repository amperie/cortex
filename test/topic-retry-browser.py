"""Exercise the deployed topic cards in Chromium with controlled naming responses."""
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import urlopen


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/topics-ui.js":
            with urlopen(os.environ["CORTEX_UI_URL"] + self.path, timeout=10) as response:
                body = response.read()
            kind = "text/javascript"
        else:
            body = b"""<main></main><aside></aside><output id="out"></output>
<script type="module">
import {topicsView} from './topics-ui.js';
let lists=0; const calls=[];
window.fetch=async(_,options)=>{
  const {action,id}=JSON.parse(options.body);
  if(action==='settings')return Response.json({threshold:0.6});
  if(!action){
    lists++;
    return Response.json({threshold:0.6,items:4,unclustered:0,topics:['first','second'].map(id=>({id,
      members:['chat','document'].map(source=>({id:id+source,source,label:id,evidence:[]}))}))});
  }
  calls.push(id);
  return calls.length===1 ? Response.json({error:'Topic description unavailable: destination restricted'},{status:503})
    : Response.json({name:id,summary:'Ready'});
};
const tick=()=>new Promise(r=>setTimeout(r,10));
const formRoot=document.querySelector('main');
topicsView(formRoot,document.querySelector('aside'),'test',[],new AbortController().signal);
await tick(); formRoot.querySelector('form').requestSubmit(); await tick();
const [first,second]=formRoot.querySelectorAll('article');
const retry=[...first.querySelectorAll('button')].find(b=>b.textContent==='Retry naming');
if(retry.hidden || !first.textContent.includes('Cloud fallback') || second.querySelector('h3').textContent!=='second')throw Error('failure isolation');
retry.click(); await tick();
if(lists===1 && calls.join()==='first,second,first' && first.querySelector('h3').textContent==='first' && retry.hidden)
  document.querySelector('#out').textContent='PASS';
</script>"""
            kind = "text/html"
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Page) as server, tempfile.TemporaryDirectory() as profile:
        Thread(target=server.serve_forever, daemon=True).start()
        flags = ["--no-sandbox"] if os.getenv("CORTEX_TEST_NO_SANDBOX") == "1" else []
        run = subprocess.run([os.environ["CORTEX_BROWSER"], *flags, "--headless", "--disable-gpu",
                              "--user-data-dir=" + str(Path(profile)), "--virtual-time-budget=3000",
                              "--dump-dom", f"http://127.0.0.1:{server.server_port}/"],
                             capture_output=True, text=True, timeout=30, check=True)
        assert '<output id="out">PASS</output>' in run.stdout, run.stdout
        print("PASS: first topic failed, second completed, retry named the first without rediscovery")
