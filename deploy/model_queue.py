"""Bounded priority queue, FIFO within each class. The oldest waiter executes its ready group without a collection timer."""
from collections import deque
from concurrent.futures import Future
from threading import Condition
from time import monotonic


class ModelQueue:
    def __init__(self, capacity, max_batch=1, lanes=1):
        if lanes < 1 or capacity < 1 or not 1 <= max_batch <= 32:
            raise ValueError("Invalid queue capacity or batch size")
        self.cv = Condition()
        self.waiters = deque()
        self.free = deque(range(lanes))
        self.lanes = lanes
        self.capacity = capacity
        self.max_batch = max_batch

    def run(self, body, key, eligible, timeout, dispatch):
        return self.run_on_lane(body, key, eligible, timeout, lambda lane, rows: dispatch(rows))

    def run_on_lane(self, body, key, eligible, timeout, dispatch, interactive=False):
        deadline = monotonic() + timeout
        result = Future()
        ticket = (body, key, eligible, deadline, result, interactive)
        with self.cv:
            if len(self.waiters) >= self.capacity:
                raise TimeoutError("Queue full")
            if interactive:
                pos = next((i for i,t in enumerate(self.waiters) if not t[5]),len(self.waiters))
                self.waiters.insert(pos,ticket)
            else:
                self.waiters.append(ticket)
            while not result.running() and not result.done():
                if monotonic() >= deadline or not eligible():
                    self.waiters.remove(ticket)
                    self.cv.notify_all()
                    raise TimeoutError("Admission expired")
                if self.waiters[0] is ticket and self.free:
                    group = [self.waiters.popleft()]
                    result.set_running_or_notify_cancel()
                    while self.waiters and len(group) < self.max_batch:
                        item = self.waiters[0]
                        if key is None or item[1] != key:
                            break
                        self.waiters.popleft()
                        if monotonic() >= item[3] or not item[2]():
                            item[4].set_exception(TimeoutError("Admission expired"))
                            continue
                        item[4].set_running_or_notify_cancel()
                        group.append(item)
                    lane = self.free.popleft()
                    self.cv.notify_all()
                    break
                self.cv.wait(min(.2, max(0, deadline - monotonic())))
            else:
                group = []
        if group:
            try:
                replies = dispatch(lane, [item[0] for item in group])
                if len(replies) != len(group):
                    raise ValueError("Wrong number of inference results")
                for item, reply in zip(group, replies):
                    item[4].set_result(reply)
            except Exception as exc:
                for item in group:
                    if not item[4].done():
                        item[4].set_exception(exc)
            finally:
                with self.cv:
                    self.free.append(lane)
                    self.cv.notify_all()
        return result.result()

    def locked(self):
        with self.cv:
            return len(self.free) < self.lanes
