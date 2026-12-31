import contextlib
import io
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"uat"))
import manual_ingest as ingest


class LiveExclusions(unittest.TestCase):
    def run_selection(self, ids, check=False):
        live=Mock()
        live.execute.side_effect=[[("blocked","skip")],[("lab","include")]]
        chats=[dict(id=k,title=k,project="lab") for k in ("allowed","blocked")]
        source=dict(kind="worker-codex",label="Windows",account="demo",optIn=False,unavailable=False,filter=True,chats=chats)
        job=dict(id="test",destination="live",name="",verifyOnly=check,sources=[dict(id="windows",filter="",chatIds=ids)])
        status=Mock()
        with patch.dict(os.environ,DATABASE_URL="fixture",CORTEX_EMBED_REVISION="fixture"), patch.object(ingest.psycopg,"connect") as connect, patch.object(ingest,"server") as server, patch.object(ingest,"import_one") as worker, contextlib.redirect_stdout(io.StringIO()) as log:
            summary=ingest.execute(job,{"windows":(source,("w11",))},live,None,status)
        self.assertIn("Skipping blocked (blocked)",log.getvalue())
        return summary,worker,connect,server,status

    def test_mixed(self):
        summary,worker,_,index,_=self.run_selection(["allowed","blocked"])
        self.assertEqual(worker.call_args.args[1]["chatIds"],["allowed"])
        self.assertIn("blocked",summary)
        self.assertTrue(index.called)

    def test_all_excluded(self):
        summary,worker,connect,index,_=self.run_selection(["blocked"])
        self.assertIn("Nothing to import",summary)
        worker.assert_not_called()
        connect.assert_not_called()
        index.assert_not_called()

    def test_check_only(self):
        _,worker,_,index,status=self.run_selection(["allowed","blocked"],True)
        self.assertEqual(status.call_args.args[0],"Checks completed")
        self.assertIn("blocked",status.call_args.args[1])
        worker.assert_not_called()
        index.assert_not_called()
