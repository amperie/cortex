"""Publish only Compose service states. Never expose the Docker socket to the API."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import yaml


def observe(stack):
    services = {s: "missing" for s, cfg in stack["services"].items() if not cfg.get("profiles")}
    try:
        output = subprocess.check_output([
            "docker", "ps", "-a", "--filter", "label=com.docker.compose.project="+stack["name"],
            "--format", '{{.Label "com.docker.compose.service"}}|{{.Label "com.docker.compose.oneoff"}}|{{.State}}|{{.Status}}'
        ], timeout=4, text=True)
    except (OSError, subprocess.SubprocessError):
        return dict.fromkeys(services, "unavailable")
    seen = set()
    for line in output.splitlines():
        service, once, state, status = line.split("|", 3)
        if service not in services or once.lower() == "true":
            continue
        if state == "running":
            for marker, value in [("(unhealthy)", "unhealthy"), ("(healthy)", "healthy"), ("(health: starting)", "starting")]:
                if marker in status:
                    state = value
                    break
        services[service] = "multiple" if service in seen else state
        seen.add(service)
    return services


def publish(folder, stacks):
    rows = [dict(stack=name, service=s, state=state) for name, cfg in stacks.items()
            for s, state in observe(cfg).items()]
    with tempfile.NamedTemporaryFile(mode="w", dir=folder, delete=False) as f:
        json.dump(dict(checked=int(time.time()*1000), containers=rows), f)
        if hasattr(os, "fchmod"):
            os.fchmod(f.fileno(), 0o644)
    os.replace(f.name, folder/"containers.json")


if __name__ == "__main__":
    platform = Path(os.environ["CORTEX_CONFIG"]).parent
    stacks = {key: yaml.safe_load((platform/(key+".yaml")).read_text()) for key in ("app", "hindsight")}
    while True:
        publish(Path.cwd()/"replay-control", stacks)
        time.sleep(15)
