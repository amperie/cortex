"""Run on an idle Z440 GPU under experiment locks. No production records or cloud calls."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import fcntl
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from model_queue import ModelQueue
from runtime_config import read_config


def benchmark(cfg, gpu, cap, rounds):
    rt=cfg["localRuntime"]
    repo=rt.get("repository",cfg["routes"]["local"]["model"])
    args=[os.path.expanduser(rt["modelPython"]),str(Path(__file__).with_name("gpu-model.py")),repo,
          str(os.getpid()),rt.get("revision","main"),rt.get("quantization","auto")]
    env=dict(os.environ,CUDA_VISIBLE_DEVICES=gpu,CORTEX_VRAM_RESERVE_MIB=str(rt.get("vramReserveMiB",512)))
    queue=ModelQueue(32,cap)
    latencies=[]
    sizes=Counter()
    def run(worker):
        def submit(index,interactive):
            started=time.monotonic()
            prompt=(f'Return a JSON object with a short title for experiment {index} about held-out evaluation.'
                    if interactive else f'Classify this chat excerpt {index} as durable or transient. Return JSON with decision and one short reason. We repeated a held-out evaluation across three seeds and found the gain persisted.')
            body=dict(messages=[dict(role="user",content=prompt)],max_tokens=64)
            def dispatch(bodies):
                worker.stdin.write(json.dumps(bodies)+"\n")
                worker.stdin.flush()
                return json.loads(worker.stdout.readline())
            response=queue.run(body,None if interactive else "ingestion",lambda: True,180,dispatch)
            if not response.get("choices",[{}])[0].get("message",{}).get("content"):
                raise RuntimeError("Generation failed")
            return time.monotonic()-started,response["cortex_batch_size"]
        with ThreadPoolExecutor(10) as clients:
            for f in [clients.submit(submit,i,False) for i in range(4)]:
                f.result()
            with tempfile.NamedTemporaryFile(mode="w+") as samples:
                poll=subprocess.Popen(["nvidia-smi","-i",gpu,"--query-gpu=memory.used","--format=csv,noheader,nounits","-lms","100"],stdout=samples)
                try:
                    duration=0
                    for r in range(rounds):
                        start=time.monotonic()
                        jobs=[clients.submit(submit,8*r+i,False) for i in range(8)]
                        for f in jobs:
                            _,size=f.result()
                            sizes[size]+=1
                        duration+=time.monotonic()-start
                        jobs=[clients.submit(submit,10*r+i,i in (2,5,8)) for i in range(9)]
                        for i,f in enumerate(jobs):
                            delay,_=f.result()
                            if i in (2,5,8):
                                latencies.append(delay)
                finally:
                    poll.terminate()
                    poll.wait()
                samples.seek(0)
                peak=max(int(line) for line in samples if line.strip().isdigit())
            return dict(cap=cap,ingest_per_second=round(8*rounds/duration,3),interactive_samples=len(latencies),
                        interactive_p95_s=round(sorted(latencies)[math.ceil(.95*len(latencies))-1],3),
                        peak_gpu_mib=peak,ingest_requests_by_actual_batch_size=dict(sizes))
    with subprocess.Popen(args,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as worker:
        try:
            if not json.loads(worker.stdout.readline()).get("ready"):
                raise RuntimeError("Model failed to load")
            return run(worker)
        finally:
            worker.terminate()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gpu")
    parser.add_argument("--rounds",type=int,default=5)
    args=parser.parse_args()
    cfg=read_config()
    with ExitStack() as stack:
        for lock in sorted({Path(p).expanduser()/(args.gpu+".lock") for p in cfg["localRuntime"]["lockDirs"]}):
            flock=stack.enter_context(lock.open("ab"))
            fcntl.flock(flock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if subprocess.check_output(["nvidia-smi","-i",args.gpu,"--query-compute-apps=pid","--format=csv,noheader"]).strip():
            sys.exit("GPU has active compute")
        for cap in (1,2):
            print(json.dumps(benchmark(cfg,args.gpu,cap,args.rounds)),flush=True)

