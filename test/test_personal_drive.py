import importlib.util
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"uat"))
from personal_drive import personal_scopes

spec=importlib.util.spec_from_file_location("publisher",Path(__file__).resolve().parents[1]/"uat/publish-personal-drive.py")
publisher=importlib.util.module_from_spec(spec);spec.loader.exec_module(publisher)


class PersonalDriveTest(unittest.TestCase):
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
