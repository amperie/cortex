"""Freeze a mounted My Drive, or an explicitly named subtree, for repeatable ingestion."""
import argparse
import hashlib
import json
from pathlib import Path
import os
import shutil
import tarfile
import tempfile

parser=argparse.ArgumentParser()
parser.add_argument("root",type=Path)
parser.add_argument("archive",type=Path)
parser.add_argument("--account",required=True)
parser.add_argument("--folder",action="append",default=[])
parser.add_argument("--exclude-folder",action="append",default=[],help="Exact directory path relative to the Drive root")
parser.add_argument("--suffix",action="append",default=[],help="Include only files with this extension")
args=parser.parse_args()
root=args.root.resolve(strict=True)
with tempfile.TemporaryDirectory() as tmp:
    stage=Path(tmp)
    blobs=stage/"blobs"
    blobs.mkdir()
    items={}
    for selection in args.folder or ["."]:
        base=(root/selection).resolve(strict=True)
        if not base.is_relative_to(root):raise ValueError("Folder outside selected Drive")
        for parent,dirs,files in os.walk(base,onerror=lambda err:(_ for _ in ()).throw(err),followlinks=False):
            folder=Path(parent)
            dirs[:]=[d for d in dirs if (folder/d).relative_to(root).as_posix() not in args.exclude_folder]
            rel=folder.relative_to(root).as_posix()
            items[rel]={"path":rel,"kind":"folder"}
            for name in sorted(files):
                source=folder/name
                if args.suffix and source.suffix.lower() not in args.suffix:continue
                key=source.relative_to(root).as_posix()
                if key in items:continue
                entry={"path":key,"kind":"file","size":source.stat().st_size}
                items[key]=entry
                if source.is_symlink() or not source.resolve().is_relative_to(root):
                    entry["state"]="shortcut"
                    continue
                pending=stage/"partial"
                try:
                    before=source.stat()
                    with source.open("rb") as src,pending.open("wb") as dst:
                        h=hashlib.sha256()
                        while chunk:=src.read(1024*1024):
                            h.update(chunk);dst.write(chunk)
                    after=source.stat()
                    if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):raise RuntimeError("Source changed during capture")
                    digest=h.hexdigest()
                    if (blobs/digest).exists():pending.unlink()
                    else:pending.rename(blobs/digest)
                    entry.update(sha256=digest,state="native pointer" if source.suffix.lower() in (".gdoc",".gsheet",".gslides") else "archived")
                except OSError as error:
                    pending.unlink(missing_ok=True)
                    entry.update(state="unreadable",error=error.errno)
    manifest={"account":args.account,"folders":args.folder or ["."],"items":[items[k] for k in sorted(items)]}
    (stage/"manifest.json").write_text(json.dumps(manifest,sort_keys=True),encoding="utf-8")
    with tarfile.open(args.archive,"w") as archive:
        archive.add(blobs,arcname="blobs");archive.add(stage/"manifest.json",arcname="manifest.json")
    from collections import Counter
    print(dict(Counter(i.get("state","folder") for i in items.values())))
