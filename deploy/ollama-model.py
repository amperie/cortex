"""Private Ollama process for one leased allocation. Stdout is the controller protocol."""
import json
import os
import socket
import subprocess
import sys
import time
from urllib.request import Request, urlopen


def request(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    with urlopen(Request(url + path, data, {"Content-Type": "application/json"}), timeout=180) as r:
        return json.load(r)


repository, quantization, context = sys.argv[1:]
model = f"hf.co/{repository}:{quantization}"
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    address = "127.0.0.1:" + str(sock.getsockname()[1])
url = "http://" + address
env = dict(os.environ, OLLAMA_HOST=address, OLLAMA_NO_CLOUD="1", OLLAMA_NUM_PARALLEL="1",
           OLLAMA_MAX_LOADED_MODELS="1", OLLAMA_SCHED_SPREAD="1" if "," in os.environ["CUDA_VISIBLE_DEVICES"] else "0")
server = subprocess.Popen([env.get("CORTEX_OLLAMA_BIN", "ollama"), "serve"], env=env, stdout=sys.stderr)
try:
    for _ in range(100):
        if server.poll() is not None:
            raise RuntimeError("Dedicated Ollama server exited")
        try:
            request("/api/version")
            break
        except OSError:
            time.sleep(0.1)
    if not any(m["name"].lower()==model.lower() for m in request("/api/tags")["models"]):
        request("/api/pull", {"model": model, "stream": False})
    options = {"num_ctx": int(context), "temperature": 0}
    request("/api/generate", {"model": model, "prompt":"Say ready.", "keep_alive": -1,
                              "stream": False, "options": dict(options,num_predict=1)})
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        try:
            body = json.loads(line)
            output_format = body.get("response_format", {}).get("json_schema", {}).get("schema", "json")
            result = request("/api/chat", {"model": model, "messages": body["messages"], "stream": False, "format":output_format,
                             "keep_alive": -1, "options": dict(options, num_predict=body["max_tokens"])})
            reply = {"choices": [{"message": result["message"]}]}
        except (ValueError, KeyError, OSError):
            reply = {"error": "Ollama inference failed"}
        print(json.dumps(reply), flush=True)
finally:
    server.terminate()
    server.wait(timeout=5)
