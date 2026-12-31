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

def capture_selected(mount, owner, folders, archive, on_error=None, only=None, *, whole=False):
    """Archive descendants of explicitly selected folders, preserving Drive-relative paths."""
    import hashlib
    root = mount.resolve(strict=True)
    if not isinstance(folders, list) or not 1 <= len(folders) <= 500:
        raise ValueError("Select at least one Drive folder")
    selected=None if only is None else set(only)
    subtrees=tuple(k for k in selected or () if k.endswith("/"))
    def included(path):
        return selected is None or path in selected or (path+"/").startswith(subtrees)
    paths = set()
    for folder in folders:
        if whole and folder=="." and folders==["."]:
            paths.add(root);continue
        if not isinstance(folder, str) or "\\" in folder or any(p in ("", ".", "..") for p in folder.split("/")):
            raise ValueError("Invalid Drive folder")
        if selected is not None and not any(k==folder or k.startswith(folder+"/") for k in selected):continue
        path = root/folder
        try:
            if not path.is_relative_to(root) or path.resolve(strict=True) != path or not path.is_dir():
                raise ValueError("Drive folder moved or unavailable")
        except (ValueError,OSError) as exc:
            if not on_error:raise
            on_error(folder+"/",exc)
            continue
        paths.add(path)
    blobs = archive/"blobs"
    blobs.mkdir(parents=True, exist_ok=True)
    items = []
    def fail(error):
        if not on_error:raise error
        on_error(Path(error.filename).relative_to(root).as_posix()+"/",error)
    for path in sorted(paths):
        if any(parent in paths for parent in path.parents):
            continue
        for parent, dirs, files in os.walk(path, followlinks=False, onerror=fail):
            parent = Path(parent)
            dirs[:] = [d for d in dirs if (parent/d).resolve() == parent/d]
            relative=parent.relative_to(root).as_posix()
            if relative!="." and included(relative):items.append({"path":relative,"kind":"folder"})
            for name in files:
                source = parent/name
                row = {"path":source.relative_to(root).as_posix(),"kind":"file"}
                if not included(row["path"]):continue
                items.append(row)
                try:
                    if source.resolve() != source or source.suffix.lower() in (".lnk",".gshortcut"):
                        row["state"]="shortcut"
                        continue
                    if source.suffix.lower() in (".gdoc",".gsheet",".gslides",".gdraw",".gform",".gmap",".gsite"):
                        row["state"]="native pointer"
                        continue
                    before = source.stat()
                    digest = hashlib.sha256()
                    with tempfile.NamedTemporaryFile(dir=blobs,delete=False) as tmp:
                        temp = Path(tmp.name)
                    try:
                        with source.open("rb") as inp, temp.open("wb") as out:
                            while chunk := inp.read(1024*1024):
                                digest.update(chunk)
                                out.write(chunk)
                        after=source.stat()
                        if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns) or temp.stat().st_size!=after.st_size:
                            raise ValueError("Drive file changed during copy: "+row["path"])
                        key=digest.hexdigest()
                        temp.chmod(0o644)
                        try:
                            os.link(temp,blobs/key)
                        except FileExistsError:
                            pass
                        row.update(sha256=key,size=after.st_size,state="archived")
                    finally:
                        temp.unlink(missing_ok=True)
                except (OSError,ValueError) as exc:
                    if not on_error:raise
                    items.pop()
                    on_error(row["path"],exc)
    return {"account":owner,"items":items}
