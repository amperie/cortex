"""Build non-overlapping personal Drive scopes from the available snapshot manifests."""
import json
import os
import re
import shutil
import tempfile
from pathlib import Path


def personal_scopes(home, owner, library, supplemental, active):
    archive = home/"drive-sources"
    manifest = archive/"personal"/"manifest.json"
    snapshots = [(manifest, archive), (active/"manifest.json",active), (home/supplemental/"manifest.json", home/supplemental)]
    source = None
    full = False
    root = archive
    for path, candidate in snapshots:
        if path.is_file():
            obj = json.loads(path.read_bytes())
            source = next((m for m in obj.get("sources",[obj]) if m["account"].casefold()==owner.casefold()), None)
            if source:
                root = candidate
                full = "." in source["folders"]
                break
    items = source["items"] if source else []
    reading = archive/"personal"/"reading.json"
    supplement = []
    if reading.is_file() and (root != archive or not manifest.exists() or reading.stat().st_mtime_ns > manifest.stat().st_mtime_ns):
        update = json.loads(reading.read_bytes())
        if update["account"].casefold()!=owner.casefold() or update["folders"]!=[library]:
            raise ValueError("Unexpected personal reading snapshot")
        items = [i for i in items if i["path"]!=library and not i["path"].startswith(library+"/")]
        supplement = update["items"]
    parts = {}
    for origin, rows in ((root,items),(archive,supplement)):
        for item in rows:
            rel = item["path"]
            path = Path(rel)
            dirs = path.parts if item.get("kind")=="folder" else path.parts[:-1]
            key = "."
            for i, segment in enumerate(dirs):
                label = re.sub(r"^[\d\s._-]+","",segment).casefold()
                if segment==library or label in ("reading list","reading lists","reading library"):
                    key = "/".join(dirs[:i+2])
                    break
            if key not in parts:
                parts[key]=(origin,[])
            parts[key][1].append(item)
    return full, parts


def publish_originals(root, archive, items):
    if root.resolve() == archive.resolve():
        return
    blobs = archive/"blobs"
    blobs.mkdir(parents=True, exist_ok=True)
    for digest in {item["sha256"] for item in items if item.get("sha256")}:
        if not re.fullmatch("[a-f0-9]{64}",digest):
            raise ValueError("Invalid Drive blob")
        dest = blobs/digest
        if dest.exists():
            continue
        src = root/"blobs"/digest
        try:
            os.link(src,dest)
        except FileExistsError:
            continue
        except OSError:
            with tempfile.NamedTemporaryFile(dir=blobs, delete=False) as tmp:
                temp = Path(tmp.name)
            try:
                shutil.copyfile(src,temp)
                temp.chmod(0o644)
                temp.replace(dest)
            finally:
                temp.unlink(missing_ok=True)
