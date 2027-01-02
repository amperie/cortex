import sys
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy"))
from source_sync import run


class SourceSyncTest(unittest.TestCase):
    def test_publication_grant_only_reaches_server(self):
        import yaml
        root = Path(__file__).resolve().parents[1]
        render = runpy.run_path(str(root / "deploy/render-platform.py"))["render"]
        config = yaml.safe_load((root / "config.yaml").read_text(encoding="utf8"))
        key = "CORTEX_RESEARCHER_STUDY"
        config["researcherSources"] = {"sample": {"enabled":True, "tokenEnv":key}}
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "source.yaml"
            source.write_text(yaml.safe_dump(config))
            render(source, Path(folder), "test")
            services = yaml.safe_load((Path(folder)/"app.yaml").read_text())["services"]
            self.assertEqual(services["server"]["environment"][key], "${CORTEX_RESEARCHER_STUDY:?required}")
            self.assertNotIn(key, str(services["worker"]))

    def test_publication_cutover_only_affects_the_enrolled_project(self):
        source = dict(account="lab", project="a", enabled=True, collection="states")
        config = {"syncSources": {"a": source, "b": {**source, "project":"b"}},
                  "researcherSources": {"study": dict(account="lab", project="a", enabled=True)}}
        sync = Mock()
        self.assertEqual(run(config, sync), 0)
        self.assertTrue(sync.call_args_list[0].args[0]["_publications"])
        self.assertNotIn("_publications", sync.call_args_list[1].args[0])
        self.assertNotIn("_publications", source)

    def test_opt_in_only_and_stable_enrollment(self):
        sync = Mock()
        config = {"nuresaSources": {"old": {"enabled": True}}, "syncSources": {
            "a": {"project": "a", "enabled": True}, "b": {"project": "b", "enabled": True},
            "missing": {}, "disabled": {"enabled": False}, "string": {"enabled": "true"}}}
        self.assertEqual(run(config, sync), 0)
        self.assertEqual([c.args[0] for c in sync.call_args_list], [{"project": "a"}, {"project": "b"}])

    def test_empty_and_partial_failure(self):
        sync = Mock(side_effect=[ValueError(), None])
        self.assertEqual(run({}, sync), 0)
        sync.assert_not_called()
        self.assertEqual(run({"syncSources": {"a": {"enabled": True}, "b": {"enabled": True}}}, sync), 1)
        self.assertEqual(sync.call_count, 2)
