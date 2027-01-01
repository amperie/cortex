import json
import os
import tempfile
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch
from uuid import uuid4

import psycopg

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'uat'))
import manual_ingest as ingest
from container_monitor import observe, publish


class WorkspaceBackend(unittest.TestCase):
    def test_service_states(self):
        stack=dict(name='demo',services=dict(server={},api={},lan={},worker=dict(profiles=['manual'])))
        output='server|False|running|Up (healthy)\napi|False|running|Up (unhealthy)\nlan|True|exited|Exited\n'
        with patch.object(subprocess,'check_output',return_value=output) as ps:
            self.assertEqual(observe(stack),dict(server='healthy',api='unhealthy',lan='missing'))
            self.assertIn('label=com.docker.compose.project=demo',ps.call_args.args[0])
            with tempfile.TemporaryDirectory() as folder:
                publish(Path(folder),{'app':stack})
                rows=json.loads((Path(folder)/'containers.json').read_text())['containers']
                self.assertEqual(rows[0],dict(stack='app',service='server',state='healthy'))
                self.assertEqual(len(rows),3)
            ps.side_effect=TimeoutError()
            self.assertEqual(set(observe(stack).values()),{'unavailable'})

    @unittest.skipUnless(os.getenv('TEST_DATABASE_URL'),'requires disposable PostgreSQL')
    def test_cancel_waiting_agent(self):
        dsn=os.environ['TEST_DATABASE_URL']
        with patch.dict(os.environ,DATABASE_URL=dsn),psycopg.connect(dsn,autocommit=True) as db:
            subprocess.run(['node','src/migrate.mjs'],cwd=root,check=True)
            job=dict(id=str(uuid4()),name='',destination='live',sources=[dict(id='chats',filter='')])
            source=dict(kind='worker-codex',account='demo',label='Chats',chats=[dict(id='chat',project='lab')],
                        unavailable='',optIn=False)
            outcomes=[]
            def stopped():
                return bool(db.execute('SELECT 1 FROM worker_chat_requests WHERE request_id=%s',(job['id'],)).fetchone()) or bool(outcomes)
            with patch.object(ingest,'run_indexes') as index:
                ingest.execute(job,{'chats':(source,['studio'])},db,root,lambda *args:None,outcomes,stopping=stopped)
                index.assert_called_once()
            self.assertTrue(job['stopped'])
            self.assertEqual(outcomes[0]['state'],'deferred')
            self.assertFalse(db.execute('SELECT 1 FROM worker_chat_requests WHERE request_id=%s',(job['id'],)).fetchone())


if __name__=='__main__':unittest.main()
