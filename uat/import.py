"""Synthetic acceptance corpus v1, delivered through the Cortex import interfaces."""
import base64

import json
import os
import sys
import hashlib
from pathlib import Path
import runpy



import psycopg
import requests

from mlflow import MlflowClient
from pymongo import MongoClient


sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"deploy"))
connector=runpy.run_path(str(Path(__file__).resolve().parents[1]/"deploy/mlflow_mongo.py"))
sync=connector["sync"]
fingerprints={}

def fingerprint(key,payload):
    fingerprints[key]=hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
projects = [
    ("canopy", "Canopy temperature", "Tree cover reduced afternoon heat", 0.82, "codex-local"),
    ("estuary", "Estuary monitoring", "Salinity failed to generalize across sites", 0.41, "claude-export"),
    ("transit", "Transit reliability", "Headway control improved arrival accuracy", 0.76, "chatgpt-export"),
]
uri=os.environ["CORTEX_FIXTURE_TRACKING_URI"]
root_dir=Path(os.environ["CORTEX_CORPUS"]).resolve()
api_url=os.environ["CORTEX_API_URL"]
account=os.environ["CORTEX_CORPUS_ACCOUNT"]

preparing=sys.argv[1:]==["--prepare"]
def post(path, **data):
    if path=="document":fingerprint("document/"+data["title"],data)
    if preparing: return {}
    token=os.environ["ADMIN_TOKEN"]
    response = requests.post(api_url+"/api/"+path, json={"account": account, **data},
                             headers={"Authorization":"Bearer "+token,"X-Cortex-Database":os.environ["CORTEX_DATABASE"],"X-Cortex-Run-Key":os.environ["CORTEX_RUN_KEY"]}, timeout=45)
    response.raise_for_status()
    return response.json()

def paper(title, finding):
    parts=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>"]
    for i in (6,7):
        parts.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents {i} 0 R >>")
    parts.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    for line in (title,finding):
        stream=f"BT /F1 12 Tf 50 700 Td ({line}) Tj ET"
        parts.append(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    pdf="%PDF-1.4\n"
    offsets=[]
    for i,obj in enumerate(parts,1):
        offsets.append(len(pdf))
        pdf+=f"{i} 0 obj\n{obj}\nendobj\n"
    xref=len(pdf)
    pdf+="xref\n0 8\n0000000000 65535 f \n"+"".join(f"{o:010d} 00000 n \n" for o in offsets)
    pdf+=f"trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF"
    return base64.b64encode(pdf.encode("ascii")).decode()

def ingest(client, db, mongo, project, title, finding, score, feed):
    experiment = client.get_experiment_by_name("Cortex corpus v1 / "+title)
    eid = experiment.experiment_id if experiment else client.create_experiment("Cortex corpus v1 / "+title)
    runs = client.search_runs([eid])
    if len(runs)>1: raise ValueError("Corpus experiment changed")
    rid = runs[0].info.run_id if runs else client.create_run(eid, start_time=1700000000000, run_name=title).info.run_id
    if not client.get_metric_history(rid, "accuracy"):
        client.log_metric(rid, "accuracy", score, timestamp=1700000001000, step=1)
    if client.get_run(rid).info.status!="FINISHED":
        client.set_terminated(rid, end_time=1700000002000)
    state={"_id":"evaluation","phase":"evaluation","campaign":project,"mlflow":{"local":rid},"metrics":{"accuracy":score}}
    collection=mongo.cortex_corpus_v1[project]
    if preparing and collection.find_one({"_id":"evaluation"}) is None:
        collection.insert_one(state)
    if list(collection.find({}))!=[state] or [(m.step,m.value,m.timestamp) for m in client.get_metric_history(rid,"accuracy")]!=[(1,score,1700000001000)]:
        raise ValueError("Upstream corpus changed: "+project)
    config=dict(account=account, project=project, experiment_id=eid, experiment_name="Cortex corpus v1 / "+title,
                tracking_uri=uri,mongo_db="cortex_corpus_v1",collection=project,mongo_tracking_key="local",params=[],metrics=["accuracy"])
    fingerprint("sources/"+project,connector["collect"](config))
    counts={} if preparing else sync(config,db)
    chat = project + "-review"
    post("rule", id=project, scope="project", action="include")
    post("import-mode", project=project, mode="research")
    turns = [("protocol","user","We decided to use a held-out baseline for "+title+"."),
             ("finding","assistant",finding+f". Observed accuracy was {score}."),
             ("noise","user","Resolve the Git rebase conflict.")]
    root = (root_dir/"chats") / feed
    root.mkdir(parents=True, exist_ok=True)
    (root/"report.md").write_text(f"# Findings\n{finding}. Observed accuracy was {score}.\n# Troubleshooting\nResolve the Git rebase conflict.\n")
    (root/"metadata.json").write_text(json.dumps({"run_id":rid,"accuracy":score,"debug":"Git rebase conflict"},indent=2))
    k,role,text=turns[1]
    turns[1]=(k,role,text+" [Report](report.md) [Metadata](metadata.json)")
    if feed == "codex-local":
        events = [{"type":"session_meta","payload":{"id":chat,"cwd":project,"thread_name":title}}]
        events += [{"type":"event_msg","payload":{"type":"user_message" if role=="user" else "agent_message","message":text}}
                   for _, role, text in turns]
        (root/"methods.md").write_text("# Methods\nWe used a disjoint evaluation split.\nGit rebase conflict.\n")
        events.extend([
            {"type":"response_item","payload":{"type":"custom_tool_call","name":"apply_patch","call_id":"methods",
                "input":"*** Begin Patch\n*** Add File: /fixture/chats/codex-local/methods.md\n+# Methods\n*** End Patch"}},
            {"type":"response_item","payload":{"type":"custom_tool_call_output","call_id":"methods",
                "output":"Success. Updated the following files:\nA methods.md"}}])
        path, body = root/"rollout-uat.jsonl", "\n".join(map(json.dumps,events))
    else:
        record = {"project_uuid":project, "name":title}
        if feed == "claude-export":
            record.update(uuid=chat, chat_messages=[{"uuid":k,"sender":"human" if role=="user" else role,"text":text}
                                                    for k,role,text in turns])
        else:
            record.update(id=chat, mapping={k:{"message":{"id":k,"author":{"role":role},"content":{"parts":[text]}}}
                                            for k,role,text in turns})
        path, body = root/"conversations.json", json.dumps([record])
    if not path.exists() or path.read_text()!=body:
        path.write_text(body)
    url = "https://uat.invalid/"+project
    pdf = post("document", kind="pdf", title=title+" paper", url=url+"/paper.pdf", base64=paper(title,finding))
    post("document", kind="website", title=title+" — ResearchQuorum review", url=url+"/review",
         text=f"ResearchQuorum fixture review of {title}. {finding}. Run {rid}.", links=[url+"/paper.pdf"])
    print(json.dumps(dict(project=project, run=rid, structured=counts, pdf=pdf)), flush=True)

if __name__ == "__main__":
    with psycopg.connect(os.environ["DATABASE_URL"]) as db, MongoClient(os.environ["CORTEX_NURESA_MONGO_URI"]) as mongo:
        client = MlflowClient(tracking_uri=uri)
        for project in projects:
            ingest(client, db, mongo, *project)
        post("document",kind="pdf",title="Unassigned field note",base64=paper("Field note","Observed temperature varied between sites."))
        feeds=[{"kind":p[4],"account":account,"root":"/fixture/chats/"+p[4],
                "attachmentRoots":["/fixture/chats/"+p[4]]} for p in projects]
        project=os.environ["CORTEX_HINDSIGHT_PROJECT"]
        post("rule",id=project,scope="project",action="include")
        post("import-mode",project=project,mode="research")
        feeds.append({"kind":"codex-local","account":account,"projectNames":{project:"NURESA"},"root":"/fixture/enrolled"})
        (root_dir/"worker.json").write_text(json.dumps({"url":api_url,"database":os.environ.get("CORTEX_DATABASE"),"checkpoint":"/state/checkpoint.json","feeds":feeds}))

        inputs={str(p.relative_to(root_dir)):hashlib.sha256(p.read_bytes()).hexdigest()
                for folder in ["chats","enrolled"] for p in sorted((root_dir/folder).rglob("*")) if p.is_file()}
        if not any(k.startswith("enrolled/") for k in inputs):raise RuntimeError("Enrolled NURESA source is missing")
        if (root_dir/"drive-manifest.sha256").exists():inputs["drive-manifest.sha256"]=(root_dir/"drive-manifest.sha256").read_text().strip()
        inputs.update(fingerprints)
        manifest=root_dir/"all-inputs-v1.json"
        if preparing and not manifest.exists():manifest.write_text(json.dumps(inputs,sort_keys=True))
        if inputs!=json.loads(manifest.read_text()):raise RuntimeError("Corpus fingerprint changed")
        enrolled=list((root_dir/"enrolled").glob("rollout-*.jsonl"))
        expected={"canopy-review":4,"estuary-review":3,"transit-review":3}
        for source in enrolled:
            lines=source.read_text().splitlines()
            chat=json.loads(lines[0])["payload"]["id"]
            if chat in expected:raise RuntimeError("Duplicate frozen chat")
            expected[chat]=len(lines)-1
        (root_dir/"expected.json").write_text(json.dumps(expected))
