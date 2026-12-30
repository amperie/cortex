"""Prepare or import real Codex source files. This path never creates example conversations."""
import hashlib
import json
import os
from pathlib import Path

def prepare(root,account,api,loading=False):
    projects=set();counts={};hashes={};feeds=[]
    for folder in sorted((root/"real").iterdir(),key=lambda p:(p.name!="nuresa",p.name)):
        if not folder.is_dir():continue
        for path in sorted(folder.glob("rollout-*.jsonl")):
            raw=path.read_bytes();lines=raw.splitlines()
            meta=json.loads(lines[0])["payload"]
            if meta["id"] in counts:raise ValueError("Repeated source chat")
            counts[meta["id"]]=len(lines)-1;projects.add(meta["cwd"])
            hashes[path.relative_to(root).as_posix()]=hashlib.sha256(raw).hexdigest()
        feed={"kind":"codex-local","account":account,"root":"/fixture/real/"+folder.name}
        if folder.name=="nuresa":feed["projectNames"]={os.environ["CORTEX_HINDSIGHT_PROJECT"]:"NURESA"}
        feeds.append(feed)
    if not counts:raise ValueError("No real source chats")
    marker=root/"drive-manifest.sha256"
    if marker.exists():hashes["mounted-drive"]=marker.read_text().strip()
    manifest=root/"all-inputs-v1.json"
    if manifest.exists() and json.loads(manifest.read_bytes())!=hashes:raise ValueError("Real corpus changed")
    manifest.write_text(json.dumps(hashes,sort_keys=True));(root/"expected.json").write_text(json.dumps(counts))
    if loading:
        import requests
        headers={"Authorization":"Bearer "+os.environ["ADMIN_TOKEN"],"X-Cortex-Database":os.environ["CORTEX_DATABASE"],"X-Cortex-Run-Key":os.environ["CORTEX_RUN_KEY"]}
        for p in sorted(projects):
            for op,params in [("rule",dict(id=p,scope="project",action="include")),("import-mode",dict(project=p,mode="research"))]:
                r=requests.post(api+"/api/"+op,json=dict(account=account,**params),headers=headers,timeout=30);r.raise_for_status()
        (root/"worker.json").write_text(json.dumps({"url":api,"database":os.environ["CORTEX_DATABASE"],"checkpoint":"/state/checkpoint.json","feeds":feeds}))
    return counts
def register_sources(db,root,account,originals,selected=None,project="",chat_ids=None):
    originals.mkdir(exist_ok=True)
    total=0
    for path in sorted(selected.glob("rollout-*.jsonl") if selected else (root/"real").glob("*/*.jsonl")):
        raw=path.read_bytes();lines=raw.splitlines();meta=json.loads(lines[0])["payload"]
        if chat_ids is not None and meta["id"] not in chat_ids:continue
        if selected and (project and meta["cwd"]!=project or not db.execute("SELECT 1 FROM chats WHERE account=%s AND id=%s AND imported IS NOT NULL AND NOT erased",(account,meta["id"])).fetchone()):continue
        sha=hashlib.sha256(raw).hexdigest();target=originals/sha
        try:os.link(path,target)
        except FileExistsError:pass
        sample=meta["id"]=="01a24a1c-a2a8-71c1-bde6-c00805393421" and len(lines)==7
        receipt=dict(sha256=sha,messages=len(lines)-1,source="Codex",collection=path.parent.name,capture="frozen excerpt" if sample else "user and assistant messages")
        if meta.get("recovered_from"):
            receipt.update(capture="restored saved turns",database=meta["recovered_from"],original_sha256=meta.get("original_sha256"))
        if db.execute("UPDATE chats SET source_archive=%s::jsonb WHERE account=%s AND id=%s",
                      (json.dumps(receipt),account,meta["id"])).rowcount!=1:raise ValueError("Missing source chat")
        total+=1
    return total
