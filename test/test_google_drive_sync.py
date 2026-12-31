import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy"))
from google_drive_sync import DOC, FOLDER, Drive, doc_tabs, drive_filing, enroll, inventory, sync


class DriveTests(unittest.TestCase):
    def test_filing_changes_with_descriptions_and_moves(self):
        def item(fid,name,parent,kind="text/markdown"):
            return dict(id=fid,name=name,parents=[parent],mimeType=kind,version="1",capabilities={"canDownload":True})
        files={f["id"]:f for f in [item("r","Notebook","",FOLDER),item("p","Drafts","r",FOLDER),
               item("top","metadata.md","r"),item("sub","metadata.md","p"),item("n","note.md","p")]}
        api=Mock()
        api.metadata.side_effect=files.get
        bodies={"top":"---\nproject: Quorum\n---\nResearch notes","sub":"idea: Reuse"}
        api.content.side_effect=lambda f:([bodies[f["id"]]],"text")
        def note():
            controls,filing=drive_filing(api,files,["r"])
            self.assertNotIn("top",filing)
            return filing["n"]
        self.assertEqual(note()["filingHierarchy"],["Quorum","Reuse"])
        self.assertEqual([m["path"] for m in note()["metadata"]],["metadata.md","Drafts/metadata.md"])
        bodies["top"]="project: Research"
        self.assertEqual(note()["project"],"Research")
        files["n"]["parents"]=["r"]
        self.assertEqual(note()["filingHierarchy"],["Research"])
        del files["top"]
        self.assertEqual(note()["metadata"],[])

    def test_postgres_import_replay_and_withdrawal(self):
        import pgserver
        import psycopg
        migrations = Path(__file__).resolve().parents[1] / "src" / "migrations"
        with tempfile.TemporaryDirectory() as tmp:
            server = pgserver.get_server(Path(tmp), cleanup_mode="stop")
            try:
                with psycopg.connect(server.get_uri(), autocommit=True) as db:
                    for prefix in ("0001","0003","0004","0019","0028","0031","0035","0038","0039"):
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
                    root=dict(id="root",name="Notebook",mimeType=FOLDER,version="1")
                    note=dict(id="note",name="test.md",mimeType="text/markdown",parents=["root"],
                              version="1",capabilities={"canDownload":True})
                    descriptor={**note,"id":"meta","name":"metadata.md"}
                    files={f["id"]:f for f in (root,note,descriptor)}
                    api.metadata.side_effect=files.get
                    api.children.side_effect=lambda _:list(files.values())[1:]
                    bodies={"note":"Drive note","meta":"project: Initial\nNotes on transferability."}
                    api.content.side_effect=lambda f:([bodies[f["id"]]],"text") if f["id"] in bodies else ([],"folder")
                    scope={"roots":["root"],"shared_drive":None}
                    def projected():
                        sync(db,api,"notes",scope,force=True)
                        return db.execute("SELECT record,passage,project FROM hydrated_passages WHERE account='notes' AND kind='document'").fetchall()
                    (record,passage,project),=projected()
                    bad={**note,"id":"bad","name":"unavailable.md"}
                    files["bad"]=bad
                    normal=api.content.side_effect
                    def sometimes_offline(f):
                        if f["id"]=="bad":raise RuntimeError("Unavailable file")
                        return normal(f)
                    api.content.side_effect=sometimes_offline
                    result=sync(db,api,"notes",scope,force=True,report=True)
                    self.assertIn(("failed","unavailable.md"),[(r["state"],r["item"]) for r in result["outcomes"]])
                    self.assertTrue(any(r["item"]=="test.md" and r["state"]=="skipped" for r in result["outcomes"]))
                    bodies["bad"]="Repaired Drive note"
                    api.content.side_effect=normal
                    files["note"]={**note,"version":"99"}
                    retried=sync(db,api,"notes",scope,force=True,report=True,only={"bad"})
                    self.assertEqual([(r["key"],r["state"]) for r in retried["outcomes"]],[("bad","imported")])
                    self.assertEqual(db.execute("SELECT drive->>'version' FROM documents WHERE account='notes' AND drive->>'fileId'='note'").fetchone()[0],"1")
                    files["note"]=note
                    del files["bad"]
                    self.assertEqual(sync(db,api,"notes",scope,force=True)["withdrawn"],1)
                    self.assertEqual(project,"Initial")
                    search="SELECT record,part FROM hydrated_passages WHERE account='notes' AND words @@ plainto_tsquery('simple','transferability')"
                    self.assertEqual(db.execute(search).fetchall(),[(record,"metadata.md")])
                    bodies["meta"]="project: Revised"
                    descriptor["version"]="2"
                    self.assertEqual(projected(),[(record,passage,"Revised")])
                    self.assertFalse(db.execute(search).fetchall())
                    del files["meta"]
                    self.assertEqual(projected(),[(record,passage,"Unassigned")])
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
