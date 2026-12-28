import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy"))
from google_drive_sync import DOC, FOLDER, Drive, doc_tabs, enroll, inventory, sync


class DriveTests(unittest.TestCase):
    def test_postgres_import_replay_and_withdrawal(self):
        import pgserver
        import psycopg
        migrations = Path(__file__).resolve().parents[1] / "src" / "migrations"
        with tempfile.TemporaryDirectory() as tmp:
            server = pgserver.get_server(Path(tmp), cleanup_mode="stop")
            try:
                with psycopg.connect(server.get_uri(), autocommit=True) as db:
                    for prefix in ("0001","0003","0004","0019","0028","0031"):
                        db.execute(next(migrations.glob(prefix+"_*.sql")).read_text(encoding="utf-8"))
                    db.execute("ALTER TABLE documents ADD COLUMN import_enabled boolean DEFAULT true")
                    scope = {"roots":["file"], "shared_drive":None}
                    api = Mock()
                    api.token.return_value = "1"
                    api.metadata.return_value = dict(id="file",name="Result",mimeType=DOC,version="2",
                                                     capabilities={"canDownload":True})
                    api.content.return_value = (["Trial includes Cortex."],"text")
                    self.assertEqual(sync(db,api,"research",scope)["updated"],1)
                    query = "SELECT passage,excerpt FROM hydrated_passages WHERE words @@ plainto_tsquery('simple','trial')"
                    citation = db.execute(query).fetchone()
                    self.assertEqual(citation[1],"Trial includes Cortex.")
                    api.changes.return_value = (True,"2")
                    self.assertEqual(sync(db,api,"research",scope)["unchanged"],1)
                    self.assertEqual(db.execute(query).fetchone(),citation)
                    api.content.assert_called_once()
                    api.metadata.return_value = None
                    self.assertEqual(sync(db,api,"research",scope)["withdrawn"],1)
                    self.assertIsNone(db.execute(query).fetchone())
            finally:
                server.cleanup()

    def test_enrollment(self):
        self.assertEqual(enroll({"account":"a","roots":["b","a","a"]})["roots"], ["a","b"])
        with self.assertRaises(ValueError):
            enroll({"account":"a","roots":["../x"]})

    def test_inventory_scope(self):
        folder = dict(id="f", mimeType=FOLDER, driveId="d")
        api = Mock()
        api.metadata.return_value = folder
        api.children.return_value = [folder, dict(id="t", mimeType=DOC, driveId="d"),
                                     dict(id="x", trashed=True), dict(id="outside", driveId="other")]
        self.assertEqual(set(inventory(api, {"roots":["f"], "shared_drive":"d"})), {"t","f"})
        api.children.assert_called_once_with("f")

    def test_nested_tabs(self):
        def tab(s):
            return {"documentTab":{"body":{"content":[{"paragraph":{"elements":[{"textRun":{"content":s}}]}}]}}}
        self.assertEqual(doc_tabs([{**tab("first"), "childTabs":[tab("child")]}]), ["first","child"])

    def test_paging_and_partial_inventory(self):
        drive = Drive(None,"shared")
        drive.get = Mock(side_effect=[{"files":[1],"nextPageToken":"next"},{"files":[2]}])
        self.assertEqual(list(drive.children("f")), [1,2])
        self.assertEqual(drive.get.call_args.args[1]["pageToken"], "next")
        drive.get = Mock(return_value={"incompleteSearch":True,"files":[]})
        with self.assertRaises(RuntimeError):
            list(drive.children("f"))

    def test_restricted_and_invalid_encoding(self):
        drive = Drive(None,None)
        drive.get = Mock(return_value=bytes([255]))
        f = dict(id="t",mimeType="text/plain")
        self.assertEqual(drive.content(f), ([], "restricted"))
        drive.get.assert_not_called()
        self.assertEqual(drive.content({**f,"capabilities":{"canDownload":True}}), ([], "unsupported_encoding"))
