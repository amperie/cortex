"""Render Docker, native service and application inputs from the release's root config."""
import os
import re
from pathlib import Path
import shlex
import sys

import yaml


def merge(base, updates):
    for key, value in updates.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            merge(base[key], value)
        else:
            base[key] = value


def render(source, dest, tag):
    config = yaml.safe_load(source.read_text())
    deploy = config.pop("deployment")
    merge(config, deploy["runtime"])
    dest.mkdir(parents=True, exist_ok=True)
    app = deploy["compose"]["app"]["services"]
    for binding in config.get("researcherSources", {}).values():
        if binding.get("enabled") is True:
            key = binding["tokenEnv"]
            if not re.fullmatch(r"CORTEX_RESEARCHER_[A-Z0-9_]+", key):
                raise ValueError("Expected a dedicated Researcher token environment name")
            app["server"]["environment"][key] = "${" + key + ":?required}"
    variables = {
        "PLATFORM_HOME": deploy["home"],
        "SERVICE_SECRETS": source.resolve().parent / ".env",
        "RESEARCH_PYTHON": deploy["python"]["researcher"],
        "MODEL_PYTHON": config["localRuntime"]["modelPython"],
        "MODEL_ENGINE": config["localRuntime"]["engine"],
        "ENCODER_PYTHON": deploy["python"]["encoder"],
        "RESTART_SECONDS": deploy["restartSeconds"],
        "START_TIMEOUT_SECONDS": deploy["startTimeoutSeconds"],
        "SERVICE_SCHEDULES": " ".join(f"{name}:{period}" for name, period in deploy["schedules"].items()),
        "SERVER_IMAGE": app["server"]["image"].replace("${CORTEX_TAG:?required}", tag),
        "WORKER_IMAGE": app["worker"]["image"].replace("${CORTEX_TAG:?required}", tag),
        **{k: v for k, v in config["settings"].items() if k in ("CORTEX_HINDSIGHT_PROJECT","CORTEX_EMBED_URL","CORTEX_EMBED_REVISION") and v},
        **deploy["replay"],
    }
    files = {f"{name}.yaml": yaml.safe_dump(doc, sort_keys=False) for name, doc in deploy["compose"].items()}
    files.update({"Caddyfile": deploy["caddy"], "config.yaml": yaml.safe_dump(config, sort_keys=False),
                  "native.env": "".join(f"export {key}={shlex.quote(os.path.expanduser(str(value)))}\n"
                                       for key, value in variables.items())})
    for name, body in files.items():
        tmp = dest / f".{name}.{os.getpid()}"
        tmp.write_text(body, encoding="utf8")
        tmp.replace(dest / name)


if __name__ == "__main__":
    if sys.argv[2:] == ["--home"]:
        print(Path(yaml.safe_load(Path(sys.argv[1]).read_text())["deployment"]["home"]).expanduser())
    else:
        render(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
