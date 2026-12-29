import sys
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy"))
from source_sync import run


class SourceSyncTest(unittest.TestCase):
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
