"""Bounded-memory complete-link greedy assignment in stable input order."""
import numpy as np
import torch


def cluster(payload):
    data = np.frombuffer(payload, dtype="<f8")
    if not np.isfinite(data).all() or not 0 <= data[0] <= 1:
        raise ValueError("Invalid threshold or vectors")
    matrix = torch.from_numpy(data[1:].copy().reshape(-1,384))
    owners = np.empty(len(matrix), dtype=np.int32)
    count = 0
    for start in range(0,len(matrix),128):
        dots = (matrix[start:start+128] @ matrix[:start+128].T).numpy()
        for i,row in enumerate(dots,start):
            minima = np.full(count,np.inf)
            np.minimum.at(minima,owners[:i],row[:i])
            best = int(minima.argmax()) if count else 0
            if not count or minima[best] < data[0]:
                best = count
                count += 1
            owners[i] = best
    return owners.tolist()
