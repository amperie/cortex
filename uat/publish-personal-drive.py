"""Publish the W11 personal Google Drive for manual Cortex ingestion. Does not run an ingest."""
import argparse
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import tarfile
import tempfile

OWNER = "pablo.i.salanova@gmail.com"


NATIVE = {".gdoc", ".gsheet", ".gslides", ".gform", ".gdraw", ".gmap", ".gsite", ".gshortcut"}


def read_entry(root, path):
    row = {"path": path.relative_to(root).as_posix(), "kind": "file"}
    if path.suffix.lower() == ".lnk" or path.is_symlink() or not path.resolve().is_relative_to(root):
        return dict(row, state="shortcut"), None
    before = path.stat()
    native = path.suffix.lower() in NATIVE
    spool = tempfile.TemporaryFile()
    try:
        digest = hashlib.sha256()
        with path.open("rb") as src:
            while chunk := src.read(1024*1024):
                digest.update(chunk)
                spool.write(chunk)
        after = path.stat()
        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns) or spool.tell() != after.st_size:
            raise RuntimeError(f"File changed during capture: {path}")
        spool.seek(0)
        return dict(row, size=after.st_size, sha256=digest.hexdigest(), state="native pointer" if native else "archived"), spool
    except OSError as error:
        spool.close()
        if native and error.errno == 22:
            return dict(row, size=before.st_size, state="native pointer"), None
        raise OSError(f"Unable to read {path}") from error
    except BaseException:
        spool.close()
        raise


def capture(root, archive, known, folders):
    root = root.resolve()
    items = []
    pending = deque()
    def abort(error):
        raise error
    def collect():
        row, spool = pending.popleft().result()
        items.append(row)
        if spool:
            with spool:
                digest = row["sha256"]
                if digest not in known:
                    entry = tarfile.TarInfo("blobs/"+digest)
                    entry.size = row["size"]
                    archive.addfile(entry, spool)
                    known.add(digest)
    with ThreadPoolExecutor(max_workers=12) as pool:
        for folder in folders:
            for parent, dirs, files in os.walk(root/folder, onerror=abort, followlinks=False):
                parent = Path(parent)
                items.append({"path":parent.relative_to(root).as_posix(),"kind":"folder"})
                dirs[:] = sorted(d for d in dirs if not (parent/d).is_symlink() and not getattr(os.path, "isjunction", lambda _: False)(parent/d))
                for name in sorted(files):
                    if len(pending) >= 24:
                        collect()
                    pending.append(pool.submit(read_entry, root, parent/name))
        while pending:
            collect()
    return {"account":OWNER,"folders":folders,"items":items}


# A retry can reuse every fully received, verified blob. Only the manifest makes
# a snapshot visible. It arrives last and is published atomically.
RECEIVER = r"""
import hashlib, os, re, sys, tarfile, tempfile
from pathlib import Path
base = Path.home()/"cortex"/"drive-sources"
manifest = None
with tempfile.TemporaryDirectory(dir=base) as tmp:
    staging = Path(tmp)/"entry"
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        for member in archive:
            if not member.isfile() or manifest:
                raise ValueError("Unexpected snapshot entry")
            is_manifest = member.name == "manifest.json"
            if not is_manifest and not re.fullmatch(r"blobs/[0-9a-f]{64}", member.name):
                raise ValueError("Invalid snapshot entry")
            digest = hashlib.sha256()
            with archive.extractfile(member) as src, staging.open("wb") as dest:
                while chunk := src.read(1024*1024):
                    dest.write(chunk)
                    digest.update(chunk)
            if is_manifest:
                manifest = staging
            else:
                if digest.hexdigest() != member.name[6:]:
                    raise ValueError("Blob hash mismatch")
                try:
                    os.link(staging, base/member.name)
                except FileExistsError:
                    pass
                staging.unlink()
    if not manifest:
        raise ValueError("Incomplete snapshot")
    os.replace(manifest, base/"personal"/sys.argv[1])
"""


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host",default="pablo@z440.lan")
    parser.add_argument("--identity",type=Path)
    parser.add_argument("--reading-only",action="store_true")
    args=parser.parse_args()
    # Resolve by account label on each capture. Drive letters can move.
    query="Get-CimInstance Win32_LogicalDisk | Where-Object { $_.VolumeName -like '"+OWNER+" - *' } | Select-Object -ExpandProperty DeviceID"
    letters=subprocess.check_output(["powershell","-NoProfile","-Command",query],text=True).split()
    if len(letters)!=1:raise SystemExit("Mount exactly one Google Drive for "+OWNER)
    root=Path(letters[0]+"/My Drive")
    folders=["06 Reading Library"] if args.reading_only else ["."]
    ssh=["ssh","-o","BatchMode=yes"]+(["-i",str(args.identity)] if args.identity else [])+[args.host]
    listing=subprocess.check_output([*ssh,'cd "$HOME/cortex/drive-sources" && mkdir -p blobs personal && find blobs -maxdepth 1 -type f -printf "%f\n"'],text=True)
    # Only publish the manifest after the complete stream has arrived.
    filename = "reading.json" if args.reading_only else "manifest.json"
    with subprocess.Popen([*ssh, "python3 -c "+shlex.quote(RECEIVER)+" "+filename], stdin=subprocess.PIPE) as remote:
        try:
            with tarfile.open(fileobj=remote.stdin,mode="w|") as tar:
                manifest=capture(root,tar,set(listing.splitlines()),folders)
                with tempfile.TemporaryFile() as payload:
                    payload.write(json.dumps(manifest).encode());entry=tarfile.TarInfo("manifest.json")
                    entry.size=payload.tell();payload.seek(0);tar.addfile(entry,payload)
        finally:
            remote.stdin.close()
        if remote.wait():raise SystemExit("Snapshot publication failed")
    print(f"Published {len(manifest['items'])} entries for {OWNER}. Refresh sources in the Ingest tab.")


if __name__=="__main__":main()
