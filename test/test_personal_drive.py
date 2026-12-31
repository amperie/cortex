import importlib.util
import io
import json
from pathlib import Path
import sys
import subprocess
import os
import hashlib
import tarfile
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"uat"))
from personal_drive import personal_scopes, capture_selected

spec=importlib.util.spec_from_file_location("publisher",Path(__file__).resolve().parents[1]/"uat/publish-personal-drive.py")
publisher=importlib.util.module_from_spec(spec);spec.loader.exec_module(publisher)


class PersonalDriveTest(unittest.TestCase):
    def test_interrupted_stream_keeps_verified_blobs_and_old_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            base=Path(tmp)/"cortex"/"drive-sources"
            (base/"personal").mkdir(parents=True)
            (base/"blobs").mkdir()
            target=base/"personal"/"manifest.json"
            target.write_bytes(b"old")
            digest=hashlib.sha256(b"file").hexdigest()
            env=dict(os.environ, HOME=tmp, USERPROFILE=tmp)
            for complete in [False,True]:
                stream=io.BytesIO()
                with tarfile.open(fileobj=stream,mode="w") as tar:
                    entries=[("blobs/"+digest,b"file")]
                    if complete:entries.append(("manifest.json",b"new"))
                    for name,data in entries:
                        entry=tarfile.TarInfo(name);entry.size=len(data)
                        tar.addfile(entry,io.BytesIO(data))
                result=subprocess.run([sys.executable,"-c",publisher.RECEIVER,"manifest.json"],
                    input=stream.getvalue(),env=env,capture_output=True)
                self.assertEqual(result.returncode==0,complete)
                self.assertEqual(target.read_bytes(),b"new" if complete else b"old")
                self.assertEqual((base/"blobs"/digest).read_bytes(),b"file")

    def test_scheduled_whole_drive_includes_root_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"drive";notes=root/"notes";notes.mkdir(parents=True)
            (root/"root.txt").write_bytes(b"root");(notes/"detail.md").write_bytes(b"detail")
            archive=Path(tmp)/"archive"
            with self.assertRaises(ValueError):capture_selected(root,"owner",["."],archive)
            captured=capture_selected(root,"owner",["."],archive,whole=True)
            self.assertEqual({r["path"] for r in captured["items"]},{"root.txt","notes","notes/detail.md"})

    def test_retry_reads_only_selected_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/"drive"
            folder=root/"notes"
            folder.mkdir(parents=True)
            (folder/"ok.txt").write_bytes(b"already captured")
            (folder/"repair.txt").write_bytes(b"now readable")
            archive=Path(tmp)/"retry"
            captured=capture_selected(root,"owner",["notes"],archive,only=["notes/repair.txt"])
            self.assertEqual([r["path"] for r in captured["items"]],["notes/repair.txt"])
            self.assertFalse((archive/"blobs"/hashlib.sha256(b"already captured").hexdigest()).exists())

    def test_capture_partition_dedup_and_subset_refresh(self):
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp);mount=home/"mount";archive=home/"drive-sources"
            (archive/"personal").mkdir(parents=True)
            lib="06 Reading Library"
            paths=["general.md",lib+"/loose.md",lib+"/Books/book.md",lib+"/Flight Reading/flight.md","Project/Reading List/note.md"]
            for name in paths:
                path=mount/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_text("same bytes")
            stream=io.BytesIO()
            with tarfile.open(fileobj=stream,mode="w") as tar:
                manifest=publisher.capture(mount,tar,set(),["."])
            stream.seek(0)
            with tarfile.open(fileobj=stream) as tar:self.assertEqual(len(tar.getnames()),1)
            (archive/"personal"/"manifest.json").write_text(json.dumps(manifest))
            def scopes():return personal_scopes(home,publisher.OWNER,lib,"expanded",home/"active")
            full,parts=scopes();self.assertTrue(full)
            self.assertEqual(set(parts),{".",lib,lib+"/Books",lib+"/Flight Reading","Project/Reading List"})
            self.assertEqual(sum(len(items) for root,items in parts.values()),len(manifest["items"]))
            (archive/"personal"/"reading.json").write_text(json.dumps({"account":publisher.OWNER,"folders":[lib],
                "items":[{"path":lib+"/New/new.md","kind":"file"}]}))
            import os
            future=(archive/"personal"/"manifest.json").stat().st_mtime+10
            os.utime(archive/"personal"/"reading.json",(future,future))
            full,parts=scopes();self.assertTrue(full);self.assertIn(".",parts);self.assertIn(lib+"/New",parts)
            self.assertNotIn(lib+"/Books",parts)
