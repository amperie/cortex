import sys
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event
from types import SimpleNamespace

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"deploy"))
from model_queue import ModelQueue
from vram_estimate import workspace_bytes


class ModelQueueTest(unittest.TestCase):
    def test_interactive_precedes_waiting_maintenance(self):
        queue = ModelQueue(4)
        order = []
        started, release = Event(), Event()
        def dispatch(lane, rows):
            order.extend(rows)
            if rows == ["active"]:
                started.set()
                self.assertTrue(release.wait(3))
            return rows
        with ThreadPoolExecutor(3) as pool:
            futures = []
            for i,name in enumerate(["active","maintenance","query"]):
                futures.append(pool.submit(queue.run_on_lane,name,None,lambda:True,5,dispatch,name=="query"))
                self.assertTrue(started.wait(2))
                for _ in range(100):
                    if len(queue.waiters)==i:
                        break
                    time.sleep(.01)
                self.assertEqual(len(queue.waiters),i)
            release.set()
            for future in futures:
                future.result()
        self.assertEqual(order,["active","query","maintenance"])

    def test_two_replicas_dispatch_independently(self):
        queue = ModelQueue(4, lanes=2)
        started, release = Event(), Event()
        def dispatch(lane, rows):
            if rows == ["slow"]:
                started.set()
                self.assertTrue(release.wait(3))
            return [(lane, row) for row in rows]
        with ThreadPoolExecutor(2) as pool:
            slow = pool.submit(queue.run_on_lane, "slow", None, lambda: True, 2, dispatch)
            self.assertTrue(started.wait(1))
            try:
                fast = queue.run_on_lane("fast", None, lambda: True, 1, dispatch)
                self.assertTrue(queue.locked())
            finally:
                release.set()
            self.assertNotEqual(fast[0], slow.result()[0])
        self.assertFalse(queue.locked())

    def test_only_ready_compatible_neighbors_batch(self):
        queue=ModelQueue(8,2)
        entered,finish=Event(),Event()
        groups=[]
        def dispatch(rows):
            groups.append(rows)
            if rows==[0]:
                entered.set()
                assert finish.wait(2)
            return [n+10 for n in rows]
        with ThreadPoolExecutor(5) as pool:
            def submit(i,key):
                return pool.submit(queue.run,i,key,lambda:True,2,dispatch)
            futures=[submit(0,"ingestion")]
            self.assertTrue(entered.wait(1))
            for i,key in enumerate(["ingestion","ingestion",None,"ingestion"],1):
                futures.append(submit(i,key))
                end=time.monotonic()+1
                while len(queue.waiters)!=i and time.monotonic()<end:
                    time.sleep(.001)
                self.assertEqual(len(queue.waiters),i)
            finish.set()
            self.assertEqual([f.result() for f in futures],[10,11,12,13,14])
        self.assertEqual(groups,[[0],[1,2],[3],[4]])

    def test_withdrawn_and_expired_requests_do_not_run(self):
        queue=ModelQueue(1,2)
        for eligible,timeout in [(False,10),(True,0)]:
            with self.assertRaises(TimeoutError):
                queue.run(1,"ingestion",lambda:eligible,timeout,self.fail)
        self.assertFalse(queue.waiters)

    def test_workspace_accounts_for_padding_and_output_budget(self):
        config=SimpleNamespace(num_attention_heads=32,num_key_value_heads=8,hidden_size=3072,
                               intermediate_size=8192,num_hidden_layers=32,vocab_size=100000)
        one=workspace_bytes(config,1,100,40)
        self.assertEqual(workspace_bytes(config,2,100,40),2*one)
        self.assertGreater(workspace_bytes(config,2,1000,40),2*one)
        self.assertGreater(workspace_bytes(config,1,100,80),one)


if __name__=="__main__":
    unittest.main()
