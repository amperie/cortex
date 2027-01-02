"""Local CPU encoder for a pinned 384-dimensional MiniLM snapshot."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path

import torch
from cortex_logging import log
from transformers import AutoModel, AutoTokenizer
from runtime_config import read_config

settings = read_config().get("encoder", {})
snapshot = Path(settings.get("snapshot") or os.environ["CORTEX_EMBED_SNAPSHOT"]).expanduser().resolve(strict=True)
tokenizer = AutoTokenizer.from_pretrained(snapshot,local_files_only=True)
model = AutoModel.from_pretrained(snapshot,local_files_only=True).cpu().eval()
if model.config.hidden_size != 384:
    raise ValueError("Expected 384-dimensional encoder")
torch.set_num_threads(int(settings.get("threads",os.getenv("CORTEX_EMBED_THREADS","2"))))


class Encoder(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self, result):
        body = json.dumps(result).encode()
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        size = int(self.headers.get("content-length","0"))
        self.connection.settimeout(10)
        if self.path == "/cluster":
            from topic_matrix import cluster
            if not 8 < size <= 8+16384*384*8 or (size-8) % (384*8):
                return self.send_error(400)
            try:
                return self.reply({"owners": cluster(self.rfile.read(size))})
            except ValueError:
                return self.send_error(400)
        if self.path != "/embed" or not 0 < size <= 800000:
            return self.send_error(400)
        try:
            self.connection.settimeout(5)
            request = json.loads(self.rfile.read(size))
            batch = "texts" in request
            texts = request["texts"] if batch else [request["text"]]
            if not isinstance(texts,list) or not 1 <= len(texts) <= 64 or any(
                    not isinstance(t,str) or not t.strip() or len(t)>2000 for t in texts):
                return self.send_error(400)
            tokens = tokenizer(texts,padding=True,return_tensors="pt",truncation=True,max_length=256)
            with torch.inference_mode():
                vectors = model(**tokens).last_hidden_state
                mask = tokens.attention_mask.unsqueeze(-1)
                pooled = (vectors*mask).sum(1)/mask.sum(1)
                values = torch.nn.functional.normalize(pooled,dim=1).tolist()
            self.reply({"model":snapshot.name,"values":values if batch else values[0]})
            log.debug("encoder.embedded")
        except (KeyError,TypeError,ValueError):
            self.send_error(400)


server = HTTPServer(("127.0.0.1",int(settings.get("port",os.getenv("CORTEX_EMBED_PORT","48934")))),Encoder)
log.info("encoder.listening")
server.serve_forever()
