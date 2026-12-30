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

    def do_POST(self):
        size = int(self.headers.get("content-length","0"))
        if self.path != "/embed" or not 0 < size <= 24000:
            return self.send_error(400)
        try:
            self.connection.settimeout(5)
            text = json.loads(self.rfile.read(size))["text"]
            if not isinstance(text,str) or not text.strip() or len(text)>2000:
                return self.send_error(400)
            tokens = tokenizer(text,return_tensors="pt",truncation=True,max_length=256)
            with torch.inference_mode():
                vectors = model(**tokens).last_hidden_state
                mask = tokens.attention_mask.unsqueeze(-1)
                pooled = (vectors*mask).sum(1)/mask.sum(1)
                values = torch.nn.functional.normalize(pooled,dim=1)[0].tolist()
            body = json.dumps({"model":snapshot.name,"values":values}).encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            log.debug("encoder.embedded")
        except (KeyError,TypeError,ValueError):
            self.send_error(400)


server = HTTPServer(("127.0.0.1",int(settings.get("port",os.getenv("CORTEX_EMBED_PORT","48934")))),Encoder)
log.info("encoder.listening")
server.serve_forever()
