import importlib.util
from pathlib import Path
import unittest
from types import SimpleNamespace as Object
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location("mlflow_test_connector", Path(__file__).resolve().parents[1] / "deploy/mlflow_mongo.py")
connector = importlib.util.module_from_spec(spec)
with patch.dict("sys.modules", {"psycopg.types.json": Object(Jsonb=object), "mlflow": Object(MlflowClient=Mock()), "pymongo": Object(MongoClient=Mock())}):
    spec.loader.exec_module(connector)


class ClassificationTest(unittest.TestCase):
    def test_recorded_commit_is_tied_to_tracker_and_zero_metric(self):
        client = connector.MlflowClient.return_value
        client.get_experiment.return_value = Object(name="Study", experiment_id="7")
        client.search_runs.return_value = [Object(info=Object(run_id="123", run_name="Baseline", status="FAILED", start_time=100, end_time=200),
                                              data=Object(params={}, metrics={"loss": 0}, tags={"mlflow.source.git.repoURL": "git@github.com:Owner/Repo.git", "mlflow.source.git.commit": "a"*40}))]
        client.get_metric_history.return_value = [Object(timestamp=105, step=0, value=0)]
        data = connector.collect_mlflow({"tracking_uri": "https://user:secret@track.example/team/", "experiment_name": "Study", "experiment_id": "7"}, {"mlflow-runs", "mlflow-metrics"})
        run = data["mlflow-runs"]["123"]
        self.assertEqual(run["tracking_instance"], "https://track.example/team")
        self.assertEqual(run["git_revision"], {"type": "git_revision", "repository": "owner/repo", "commit": "a"*40})
        self.assertEqual(run["status"], "FAILED")
        metric, = data["mlflow-metrics"].values()
        self.assertEqual((metric["tracking_instance"], metric["experiment"], metric["run"], metric["samples"]), ("https://track.example/team", "7", "123", [[105, 0, 0]]))

    def test_unknown_tracker_or_missing_commit_stays_unknown(self):
        self.assertIsNone(connector.tracker_identity("file:///var/private"))
        self.assertIsNone(connector.tracker_identity("https://example.com?secret=value"))
        self.assertIsNone(connector.git_revision({"mlflow.source.git.repoURL": "https://github.com/owner/repo"}))
        with patch.dict("os.environ", {"DATABRICKS_HOST": "https://workspace.example/"}):
            self.assertEqual(connector.tracker_identity("databricks"), "https://workspace.example")


if __name__ == "__main__":
    unittest.main()
