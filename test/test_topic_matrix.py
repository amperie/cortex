import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"deploy"))
try:
    import numpy as np
    from topic_matrix import cluster
except ImportError:
    cluster = None


@unittest.skipUnless(cluster, "requires the encoder runtime")
class MatrixTest(unittest.TestCase):
    def test_equivalent_assignments_across_blocks(self):
        vectors = np.random.default_rng(3).normal(size=(650,384))
        vectors[:,0] += 14
        vectors /= np.linalg.norm(vectors,axis=1)[:,None]
        threshold = .38
        owner = cluster(np.r_[threshold,vectors.ravel()].astype("<f8").tobytes())
        groups = []
        for i,v in enumerate(vectors):
            scores = [min(v@vectors[j] for j in group) for group in groups]
            if not scores or max(scores)<threshold:
                groups.append([i])
                best = len(groups)-1
            else:
                best = scores.index(max(scores))
                groups[best].append(i)
            self.assertEqual(owner[i],best)
