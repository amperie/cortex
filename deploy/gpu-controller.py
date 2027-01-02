"""Native Linux controller for one dedicated Cortex model on a leased GPU allocation."""
import contextlib
import fcntl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
from pathlib import Path
import select
import signal
import socket
import subprocess
import threading
import time
import uuid

import psycopg
from runtime_config import read_config
from cortex_logging import log
from model_queue import ModelQueue

config = read_config()
gpu = config["gpu"]
model = next(r["model"] for r in config["routes"].values() if r["provider"] == "local")
runtime = config.get("localRuntime", {})
repository = runtime.get("repository", model)
if not re.fullmatch(r"[\w.-]+/[\w.-]+", repository) or any(s in (".", "..") for s in repository.split("/")):
    raise ValueError("Expected Hugging Face owner/model")
engine = runtime.get("engine", "transformers")
reserve_mib=runtime.get("vramReserveMiB",512)
if type(reserve_mib) is not int or reserve_mib<1:
    raise ValueError("vramReserveMiB must be a positive integer")
quant = runtime.get("quantization", "auto" if engine == "transformers" else "Q4_K_M")
revision = runtime.get("revision", "main")
devices = runtime.get("gpus", [gpu])
if not isinstance(devices,list) or not devices or devices[0]!=gpu or len(set(devices))!=len(devices) or not all(re.fullmatch(r"GPU-[a-fA-F0-9-]{36}", v) for v in devices):
    raise ValueError("Specify distinct GPU UUIDs, starting with the catalog GPU")
if engine not in ("ollama","transformers") or (engine=="transformers" and quant not in ("auto","fp16","int8","int4")) or (engine=="ollama" and not re.fullmatch(r"[A-Za-z0-9_]+",quant)):
    raise ValueError("Unsupported runtime or quantization")
dsn = os.environ["DATABASE_URL"]
lock_dirs = runtime.get("lockDirs") or os.getenv("CORTEX_GPU_LOCK_DIRS","").split(os.pathsep)
if not isinstance(lock_dirs,list) or not all(lock_dirs):
    raise ValueError("Configure the shared experiment lock directories")
dirs = [Path(p).expanduser().resolve(strict=True) for p in lock_dirs]
grace = float(runtime.get("drainSeconds",os.getenv("CORTEX_DRAIN_SECONDS","30")))
model_python = os.path.expanduser(runtime.get("modelPython") or os.environ.get("CORTEX_MODEL_PYTHON") or "python3")
model_env = {k:os.environ[k] for k in ("PATH","HOME","LD_LIBRARY_PATH","CORTEX_OLLAMA_BIN","OLLAMA_MODELS","HF_HOME") if k in os.environ}
for key,var in (("ollamaBinary","CORTEX_OLLAMA_BIN"),("ollamaCache","OLLAMA_MODELS"),("huggingFaceCache","HF_HOME")):
    if key in runtime:
        model_env[var]=os.path.expanduser(runtime[key])
mode = runtime.get("gpuMode", "replicated")
if mode not in ("sharded", "replicated"):
    raise ValueError("Invalid gpuMode")
placements = [[gpu_id] for gpu_id in devices] if mode == "replicated" else [devices]
busy = ModelQueue(int(runtime.get("queueSize", 32)), runtime.get("maxBatchRequests", 1) if engine=="transformers" else 1, len(placements))
stopping = threading.Event()
workers = []
holder = None
locks = contextlib.ExitStack()


def telemetry():
    processes = {}
    for device in devices:
        output = subprocess.check_output(["nvidia-smi", "-i", device, "--query-compute-apps=pid,used_gpu_memory",
                                          "--format=csv,noheader,nounits"], text=True, timeout=4)
        for row in output.splitlines():
            pid, mib = map(int,row.split(","))
            processes[pid] = processes.get(pid,0) + mib
    return processes


def belongs(pid, root):
    while pid > 1:
        if pid == root:
            return True
        try:
            pid = int(Path(f"/proc/{pid}/stat").read_text().rsplit(")",1)[1].split()[1])
        except FileNotFoundError:
            return False
    return False


class Inference(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            return self.send_error(404)
        lease = self.headers.get("x-cortex-lease")
        if not lease or lease != holder:
            return self.send_error(403)
        self.connection.settimeout(10)
        timeout=runtime.get("queueSeconds",12)
        try:
            size=int(self.headers.get("content-length",0))
            if not 0<size<=1048576:
                return self.send_error(413)
            body=json.loads(self.rfile.read(size))
            if not isinstance(body,dict) or body.get("model")!=model or not isinstance(body.get("max_tokens"),int) or not 0<body["max_tokens"]<=max(t["maxOutputTokens"] for t in config["tasks"].values()):
                return self.send_error(400)
            messages=body.get("messages")
            if not isinstance(messages,list) or not messages or not all(isinstance(m,dict) and isinstance(m.get("role"),str) and isinstance(m.get("content"),str) for m in messages):
                return self.send_error(400)
            if "x-cortex-deadline-ms" in self.headers:
                timeout=min(timeout,int(self.headers["x-cortex-deadline-ms"])/1000-time.time())
        except (ValueError,OSError):
            return self.send_error(400)
        def eligible():
            if holder!=lease or stopping.is_set():
                return False
            try:
                return not select.select([self.connection],[],[],0)[0] or bool(self.connection.recv(1,socket.MSG_PEEK))
            except OSError:
                return False
        def dispatch(lane, bodies):
            available = tuple(workers)
            if holder != lease or lane >= len(available):
                raise PermissionError("Lease withdrawn")
            worker = available[lane]
            with psycopg.connect(dsn) as check:
                if not check.execute("SELECT 1 FROM llm_gpu_leases WHERE gpu_uuid=%s AND holder=%s AND expires_at>now()", (gpu,lease)).fetchone():
                    raise PermissionError("Lease withdrawn")
            payload = bodies if engine=="transformers" else bodies[0]
            if len(bodies)>1:
                log.info("gpu.batch",extra={"fields":{"requests":len(bodies)}})
            worker.stdin.write(json.dumps(payload) + "\n")
            worker.stdin.flush()
            response = json.loads(worker.stdout.readline())
            return response if isinstance(response,list) else [response]

        task = self.headers.get("x-cortex-task")
        key = (lease,body["max_tokens"]) if task=="import_relevance" else None
        try:
            response = busy.run_on_lane(body,key,eligible,timeout,dispatch,interactive=task in ("query_plan","answer_synthesis","search_assessment","guidance"))
            if "error" in response:
                return self.send_error(413 if response.get("status")==413 else 503)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(response).encode())
        except PermissionError:
            self.send_error(403)
        except TimeoutError:
            self.send_error(503 if holder==lease else 403)
        except (OSError, ValueError, KeyError, AttributeError, psycopg.Error):
            self.send_error(503)


def stop_model():
    global holder
    holder = None
    for worker in workers:
        if worker.poll() is None:
            try:
                os.killpg(worker.pid,signal.SIGTERM)
                worker.wait(timeout=5)
            except ProcessLookupError:
                pass
            except subprocess.TimeoutExpired:
                os.killpg(worker.pid,signal.SIGKILL)
                worker.wait(timeout=5)


def serve():
    global holder
    ready_workers = set()
    last_state = None
    started_generation = drain_start = failed_generation = None
    load_started = 0
    with psycopg.connect(dsn, autocommit=True) as db:
        if not db.execute("SELECT pg_try_advisory_lock(hashtextextended(%s,0))", ("cortex-controller/"+gpu,)).fetchone()[0]:
            raise RuntimeError("Controller already active")
        previous = db.execute("SELECT worker_pid FROM llm_gpu_observation WHERE gpu_uuid=%s",(gpu,)).fetchone()
        previous_pid = previous[0] if previous else None
        http = ThreadingHTTPServer(("127.0.0.1", int(runtime.get("port",os.getenv("CORTEX_GPU_PORT","48931")))), Inference)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        try:
            while not stopping.is_set():
                enabled, generation = db.execute("SELECT desired_enabled,generation FROM llm_gpu_control WHERE gpu_uuid=%s",(gpu,)).fetchone()
                processes = telemetry()
                if previous_pid not in processes:
                    previous_pid = None
                if workers:
                    owned_pids.update(pid for pid in processes if any(belongs(pid,w.pid) for w in workers))
                owned = sum(processes.get(pid,0) for pid in owned_pids) if workers else 0
                status = "Released by Cortex"
                load_expired = workers and len(ready_workers) < len(workers) and time.monotonic()-load_started > runtime.get("loadTimeoutSeconds",600)
                if previous_pid:
                    status = "Waiting for previous worker to release GPU"
                    owned = processes[previous_pid]
                elif workers and (not enabled or generation != started_generation or any(w.poll() is not None for w in workers) or load_expired):
                    holder = None
                    drain_start = drain_start or time.monotonic()
                    if busy.locked() and time.monotonic()-drain_start < grace:
                        status = "Draining"
                    else:
                        status = "Releasing"
                        if (any(w.poll() is not None for w in workers) or load_expired) and generation == started_generation and enabled:
                            failed_generation = generation
                        stop_model()
                        if not owned_pids.intersection(telemetry()):
                            workers.clear()
                            ready_workers.clear()
                            locks.close()
                            drain_start = None
                elif enabled and failed_generation == generation:
                    status = "Model failed; switch Off then On to retry"
                elif enabled and not workers:
                    status = "Waiting for experiment"
                    if not processes:
                        try:
                            for lock in sorted({folder/(device+".lock") for folder in dirs for device in devices}):
                                stream = locks.enter_context(lock.open("ab"))
                                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
                            if not telemetry():
                                args = (["ollama-model.py",repository,quant,str(next(r["context"] for r in config["routes"].values() if r["provider"]=="local"))]
                                        if engine=="ollama" else ["gpu-model.py",repository,str(os.getpid()),revision,quant])
                                owned_pids=set()
                                for assigned in placements:
                                    worker = subprocess.Popen([model_python,str(Path(__file__).with_name(args[0])),*args[1:]],
                                        stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,start_new_session=True,
                                        env={**model_env,"CUDA_VISIBLE_DEVICES":",".join(assigned),"CORTEX_VRAM_RESERVE_MIB":str(reserve_mib)},
                                        bufsize=1)
                                    workers.append(worker)
                                started_generation = generation
                                load_started = time.monotonic()
                                status = "Loading"
                        except BlockingIOError:
                            pass
                        finally:
                            if not workers:
                                locks.close()
                elif enabled:
                    for w in workers:
                        if w.pid not in ready_workers and select.select([w.stdout],[],[],0)[0]:
                            if json.loads(w.stdout.readline() or "{}").get("ready") is True:
                                ready_workers.add(w.pid)
                    status = "Ready" if len(ready_workers)==len(workers) and owned else "Loading"
                with db.transaction():
                    current = db.execute("SELECT generation FROM llm_gpu_control WHERE gpu_uuid=%s FOR UPDATE",(gpu,)).fetchone()[0]
                    if current == generation:
                        if status == "Ready":
                            holder = holder or str(uuid.uuid4())
                            db.execute("""INSERT INTO llm_gpu_leases(gpu_uuid,generation,holder,expires_at)
                              VALUES(%s,%s,%s,now()+interval '8 seconds') ON CONFLICT(gpu_uuid) DO UPDATE
                              SET generation=excluded.generation,holder=excluded.holder,expires_at=excluded.expires_at""",(gpu,generation,holder))
                        else:
                            holder = None
                            db.execute("DELETE FROM llm_gpu_leases WHERE gpu_uuid=%s",(gpu,))
                        db.execute("""INSERT INTO llm_gpu_observation(gpu_uuid,generation,status,model,revision,owned_mib,other_mib,active,worker_pid)
                           VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT(gpu_uuid) DO UPDATE SET generation=excluded.generation,
                           status=excluded.status,model=excluded.model,revision=excluded.revision,owned_mib=excluded.owned_mib,
                           other_mib=excluded.other_mib,active=excluded.active,worker_pid=excluded.worker_pid,seen=now()""",
                           (gpu,generation,status,model,quant if engine=="ollama" else revision,owned,sum(processes.values())-owned,int(busy.locked()),
                            workers[0].pid if workers else previous_pid))
                if current == generation and last_state != (generation, status):
                    write = log.error if status.startswith("Model failed") else log.info
                    write("gpu.state", extra={"fields": {"generation": generation, "status": status}})
                    last_state = (generation, status)
                stopping.wait(0.5)
        finally:
            stop_model()
            locks.close()
            http.shutdown()
            db.execute("DELETE FROM llm_gpu_leases WHERE gpu_uuid=%s",(gpu,))


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: stopping.set())
    serve()
