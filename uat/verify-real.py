"""Verify an explicitly selected real run. Print counts only, never source text."""
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import sys
import requests

def verify(root,name):
    account=os.environ.get("CORTEX_CORPUS_ACCOUNT","codex-w11")
    base=os.environ.get("CORTEX_API_URL","http://127.0.0.1:8841")+"/api/"
    client=requests.Session()
    client.headers.update({"Authorization":"Bearer "+os.environ["ADMIN_TOKEN"],"x-cortex-database":name})
    def post(op,**kw):
        r=client.post(base+op,json={"account":account,**kw},timeout=120)
        r.raise_for_status()
        return r.json()
    records=post("inspect")["records"]
    bychat={r["metadata"]["id"]:r for r in records if r["id"].startswith("chat:")}
    source_ids=set()
    groups=Counter();totals=Counter();citations=0
    raw_by_id={}
    for f in sorted((root/"real").glob("*/*.jsonl")):
        lines=f.read_bytes().splitlines()
        meta=json.loads(lines[0])["payload"];chat=meta["id"];source_ids.add(chat)
        data=post("conversation",id=chat,original=True)
        assert data["original"] and data["archive"]["sha256"]==hashlib.sha256(f.read_bytes()).hexdigest()
        assert data["title"] and not data["title"].lower().startswith("untitled")
        assert len(lines)-1==data["count"]==len(data["messages"])
        for raw,m in zip(lines[1:],data["messages"]):
            item=json.loads(raw)["payload"]["item"]
            assert (item["id"],"user" if item["type"]=="UserMessage" else "assistant","\n".join(v["text"] for v in item["content"]))==(m["turn"],m["role"],m["body"])
        groups[f.parent.name]+=1;totals[f.parent.name]+=data["count"]
        raw_by_id[chat]={m["turn"]:m for m in data["messages"]}
    assert set(bychat)==source_ids
    for r in records:
        for c in r["metadata"].get("citations",[]):
            message=raw_by_id[c["chat"]][c["turn"]];offset=message["offset"]
            assert isinstance(offset,int)
            source=message["body"].encode("utf-16-le")
            assert source[2*(offset+c["start"]):2*(offset+c["end"])].decode("utf-16-le")==c["excerpt"]
            citations+=1
    print(json.dumps({"verified_chats":dict(groups),"original_messages":dict(totals),"verified_group_citations":citations}))
    if (root/"drive-manifest.sha256").exists():
        drive=root/"drive-sources" if (root/"drive-sources").is_dir() else Path.home()/"cortex"/"drive-sources"
        manifest=json.loads((drive/"manifest.json").read_bytes())
        sources=manifest.get("sources",[manifest])
        imported={(d["owner"],d["path"]):r for r in records if (d:=r["metadata"].get("drive"))}
        assert set(imported)=={(s["account"],i["path"]) for s in sources for i in s["items"]}
        for s in sources:
            sample=min((i for i in s["items"] if i.get("state")=="archived"),key=lambda i:i["size"])
            r=client.post(base+"original",json=dict(account=account,documentId=imported[s["account"],sample["path"]]["metadata"]["id"]),timeout=120)
            r.raise_for_status();assert hashlib.sha256(r.content).hexdigest()==sample["sha256"]
        print(json.dumps({"verified_drive_entries":len(imported),"original_download_hash":"matched"}))
if __name__=="__main__":
    verify(Path(sys.argv[1]),sys.argv[2])
