"""Publish the W11 personal Google Drive for manual Cortex ingestion. Does not run an ingest."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import tarfile
import tempfile

OWNER = "pablo.i.salanova@gmail.com"


def capture(root, archive, known, folders):
    items = []
    def abort(error):
        raise error
    for folder in folders:
        for parent, dirs, files in os.walk(root/folder, onerror=abort, followlinks=False):
            parent = Path(parent)
            items.append({"path":parent.relative_to(root).as_posix(),"kind":"folder"})
            dirs[:] = sorted(d for d in dirs if not (parent/d).is_symlink())
            for name in sorted(files):
                path = parent/name
                row = {"path":path.relative_to(root).as_posix(),"kind":"file"}
                items.append(row)
                if path.is_symlink() or not path.resolve().is_relative_to(root.resolve()):
                    row["state"]="shortcut"
                    continue
                before = path.stat()
                with tempfile.TemporaryFile() as spool, path.open("rb") as src:
                    sha = hashlib.sha256()
                    try:
                        while chunk := src.read(1024*1024):
                            sha.update(chunk); spool.write(chunk)
                    except OSError as error:
                        if path.suffix.lower().startswith(".g") and error.errno == 22 and path.suffix.lower() in {".gdoc",".gsheet",".gslides",".gform",".gdraw",".gmap",".gsite",".gshortcut"}:
                            row.update(size=before.st_size,state="native pointer")
                            continue
                        raise OSError(f"Unable to read {path}") from error
                    after = path.stat()
                    if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns) or spool.tell()!=after.st_size:
                        raise RuntimeError(f"File changed during capture: {row['path']}")
                    digest=sha.hexdigest()
                    if digest not in known:
                        entry=tarfile.TarInfo("blobs/"+digest)
                        entry.size=after.st_size;spool.seek(0);archive.addfile(entry,spool)
                        known.add(digest)
                    row.update(size=after.st_size,sha256=digest,state="native pointer" if path.suffix.lower() in (".gdoc",".gsheet",".gslides") else "archived")
    return {"account":OWNER,"folders":folders,"items":items}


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
    receiver="""set -eu
cd "$HOME/cortex/drive-sources"
stage=$(mktemp -d .personal.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
tar -xf - -C "$stage"
test -f "$stage/manifest.json"
touch "$stage/manifest.json"
if test -d "$stage/blobs"; then
  find "$stage/blobs" -type f -exec cp -ln -t blobs -- {} +
fi
mv "$stage/manifest.json" personal/""" + ("reading.json" if args.reading_only else "manifest.json")
    with subprocess.Popen([*ssh,"bash -c "+shlex.quote(receiver)],stdin=subprocess.PIPE) as remote:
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
