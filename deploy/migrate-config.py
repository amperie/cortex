"""Build the Z440 config once, retaining the installed routes and source grants."""
import json
import os
from pathlib import Path
import sys
import subprocess
import yaml


def migrate(root, template, container=None):
    path = root / "config.yaml"
    if path.exists():
        return
    config = yaml.safe_load(template.read_text())
    old = root / "replay-catalog.json"
    if old.exists():
        previous = json.loads(old.read_text())
        runtime = {**config.get("localRuntime", {}), **previous.get("localRuntime", {})}
        config.update(previous)
        config["localRuntime"] = runtime
        if "gpus" not in previous.get("localRuntime", {}):
            runtime["gpus"] = [previous["gpu"]]
    for key, file in (("runProfiles", "replay-profiles.json"), ("analysisProfiles", "analysis-profiles.json")):
        if (root / file).exists():
            config[key] = json.loads((root / file).read_text())
    config["settings"].update(CORTEX_LEASED_CHAT_URL="http://127.0.0.1:48931/v1/chat/completions",
                              CORTEX_EVIDENCE_SYNTHESIS=True, CORTEX_REPLAY_CONTROL="/var/lib/cortex-replay")
    runtime = config["localRuntime"]
    runtime.setdefault("modelPython", str(root / "runtime/model-env/bin/python") if (root / "runtime/model-env/bin/python").exists()
                       else "~/Programming/nuresa/.venv-transfer/bin/python")
    runtime.setdefault("ollamaBinary", str(root / "runtime/ollama/bin/ollama"))
    runtime.setdefault("ollamaCache", str(root / "runtime/models"))
    if os.getenv("CORTEX_MAINTENANCE_SCOPES"):
        config["maintenanceScopes"] = json.loads(os.environ["CORTEX_MAINTENANCE_SCOPES"])
    if container:
        # Extract only the application settings supported by this release.
        # Read profile files inside the old container, where their paths resolve.
        keys = list(config["settings"])
        script = """
        const fs=require('node:fs'),e=process.env,c={settings:{}};
        for(const k of JSON.parse(process.argv[1])){
          if(!e[k])continue;
          if(k.endsWith('URL')||k.endsWith('ENDPOINT')){
            const u=new URL(e[k]);if(u.username||u.password||u.search)continue;
          }
          c.settings[k]=e[k];
        }
        for(const [k,v] of [['analysisProfiles','CORTEX_ANALYSIS_PROFILES'],['runProfiles','CORTEX_RUN_PROFILES']])
          if(e[v])c[k]=JSON.parse(fs.readFileSync(e[v],'utf8'));
        if(e.CORTEX_MAINTENANCE_SCOPES)c.maintenanceScopes=JSON.parse(e.CORTEX_MAINTENANCE_SCOPES);
        if(e.WORKERS)c.workerGrants=Object.fromEntries(Object.entries(JSON.parse(e.WORKERS)).map(([id,g])=>
          [id,{accounts:g.accounts,...(g.documentImport===true&&{documentImport:true})}]));
        process.stdout.write(JSON.stringify(c));
        """
        current=json.loads(subprocess.check_output(["docker","exec",container,"node","-e",script,json.dumps(keys)]))
        config["settings"].update(current.pop("settings"))
        config.update(current)
    tmp = path.with_name(f".config-{os.getpid()}.yaml")
    try:
        tmp.write_text(yaml.safe_dump(config, sort_keys=False))
        os.link(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


if __name__ == "__main__":
    migrate(Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3] if len(sys.argv)>3 else None)
