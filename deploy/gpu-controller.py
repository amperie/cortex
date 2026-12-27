"""Native Linux controller for one dedicated Cortex model on one NVIDIA GPU."""
import contextlib
import fcntl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import threading
import time
import uuid

import psycopg
from cortex_logging import log

config = json.loads(Path(os.environ["CORTEX_LLM_CONFIG"]).read_text())
gpu = config["gpu"]
model = next(r["model"] for r in config["routes"].values() if r["provider"] == "local")
snapshot = Path(os.environ["CORTEX_MODEL_SNAPSHOT"]).resolve(strict=True)
dsn = os.environ["DATABASE_URL"]
lock_dirs = os.environ["CORTEX_GPU_LOCK_DIRS"].split(os.pathsep)
if not all(lock_dirs):
    raise ValueError("Configure the shared experiment lock directories")
dirs = [Path(p).expanduser().resolve(strict=True) for p in lock_dirs]
grace = float(os.environ.get("CORTEX_DRAIN_SECONDS", "30"))
busy = threading.Lock()
stopping = threading.Event()
child = None
holder = None
locks = contextlib.ExitStack()


def telemetry():
    output = subprocess.check_output(["nvidia-smi", "-i", gpu, "--query-compute-apps=pid,used_gpu_memory",
                                      "--format=csv,noheader,nounits"], text=True, timeout=4)
    return {int(pid): int(mib) for pid, mib in (row.split(",") for row in output.splitlines() if row.strip())}


class Inference(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != "/v1/chat/completions" or not busy.acquire(blocking=False):
            return self.send_error(503)
        try:
            lease = self.headers.get("x-cortex-lease")
            if not holder or lease != holder or not child:
                return self.send_error(403)
            worker = child
            self.connection.settimeout(10)
            size = int(self.headers.get("content-length", 0))
            if not 0 < size <= 1048576:
                return self.send_error(413)
            body = json.loads(self.rfile.read(size))
            if body["model"] != model or not 0 < body["max_tokens"] <= max(t["maxOutputTokens"] for t in config["tasks"].values()):
                return self.send_error(400)
            with psycopg.connect(dsn) as check:
                if worker is not child or lease != holder or not check.execute(
                    "SELECT 1 FROM llm_gpu_leases WHERE gpu_uuid=%s AND holder=%s AND expires_at>now()",
                    (gpu, lease)).fetchone():
                    return self.send_error(403)
            worker.stdin.write(json.dumps(body) + "\n")
            worker.stdin.flush()
            response = json.loads(worker.stdout.readline())
            if "error" in response:
                return self.send_error(503)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(response).encode())
        except (OSError, ValueError, KeyError, AttributeError, psycopg.Error):
            self.send_error(503)
        finally:
            busy.release()


def stop_model():
    global holder
    holder = None
    if child and child.poll() is None:
        child.terminate()
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
            child.wait(timeout=5)


def serve():
    global child, holder
    ready = False
    last_state = None
    started_generation = drain_start = failed_generation = None
    load_started = 0
    with psycopg.connect(dsn, autocommit=True) as db:
        if not db.execute("SELECT pg_try_advisory_lock(hashtextextended(%s,0))", ("cortex-controller/"+gpu,)).fetchone()[0]:
            raise RuntimeError("Controller already active")
        previous = db.execute("SELECT worker_pid FROM llm_gpu_observation WHERE gpu_uuid=%s",(gpu,)).fetchone()
        previous_pid = previous[0] if previous else None
        http = ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("CORTEX_GPU_PORT","48931"))), Inference)
        threading.Thread(target=http.serve_forever, daemon=True).start()
        try:
            while not stopping.is_set():
                enabled, generation = db.execute("SELECT desired_enabled,generation FROM llm_gpu_control WHERE gpu_uuid=%s",(gpu,)).fetchone()
                processes = telemetry()
                if previous_pid not in processes:
                    previous_pid = None
                owned = processes.get(child.pid, 0) if child else 0
                status = "Released by Cortex"
                load_expired = child and not ready and time.monotonic()-load_started > 180
                if previous_pid:
                    status = "Waiting for previous worker to release GPU"
                    owned = processes[previous_pid]
                elif child and (not enabled or generation != started_generation or child.poll() is not None or load_expired):
                    holder = None
                    drain_start = drain_start or time.monotonic()
                    if busy.locked() and time.monotonic()-drain_start < grace:
                        status = "Draining"
                    else:
                        status = "Releasing"
                        if (child.poll() is not None or load_expired) and generation == started_generation and enabled:
                            failed_generation = generation
                        stop_model()
                        if child.pid not in telemetry():
                            child = None
                            ready = False
                            locks.close()
                            drain_start = None
                elif enabled and failed_generation == generation:
                    status = "Model failed; switch Off then On to retry"
                elif enabled and not child:
                    status = "Waiting for experiment"
                    if not processes:
                        try:
                            for folder in sorted(set(dirs)):
                                stream = locks.enter_context((folder/(gpu+".lock")).open("ab"))
                                fcntl.flock(stream, fcntl.LOCK_EX | fcntl.LOCK_NB)
                            if not telemetry():
                                child = subprocess.Popen([os.environ["CORTEX_MODEL_PYTHON"],str(Path(__file__).with_name("gpu-model.py")),
                                    str(snapshot),str(os.getpid())],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,
                                    env={**{k:os.environ[k] for k in ("PATH","HOME","LD_LIBRARY_PATH") if k in os.environ},
                                         "CUDA_VISIBLE_DEVICES":gpu,"HF_HUB_OFFLINE":"1"},
                                    bufsize=1)
                                started_generation = generation
                                load_started = time.monotonic()
                                status = "Loading"
                        except BlockingIOError:
                            pass
                        finally:
                            if not child:
                                locks.close()
                elif enabled:
                    if not ready and select.select([child.stdout],[],[],0)[0]:
                        ready = json.loads(child.stdout.readline() or "{}").get("ready") is True
                    status = "Ready" if ready and owned else "Loading"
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
                           (gpu,generation,status,model,snapshot.name,owned,sum(processes.values())-owned,int(busy.locked()),
                            child.pid if child else previous_pid))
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
