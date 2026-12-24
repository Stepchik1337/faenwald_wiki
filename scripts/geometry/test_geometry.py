import unittest

import numpy as np
from generate import edges, identify, partition, polygons, validate


class Geometry(unittest.TestCase):
    def test_order_and_retired_ids(self):
        a = np.array([[1, 0, 2], [1, 0, 2]])
        raw, registry = identify(a, {})
        rerun, other = identify(np.where(a, 3 - a, 0), registry)
        np.testing.assert_array_equal(raw, rerun)
        self.assertEqual(registry, other)
        changed = a.copy()
        changed[0, 0] = 0
        after, updated = identify(changed, registry)
        self.assertEqual(after[1, 2], raw[1, 2])
        self.assertNotEqual(after[1, 0], raw[1, 0])
        self.assertTrue(registry.items() <= updated.items())

    def test_input_errors(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            identify(np.ones((2, 2), dtype=int), {"a": 1, "b": 1})
        with self.assertRaisesRegex(ValueError, "no open"):
            partition(np.ones((2, 2), dtype=bool), {})

    def test_vertex_is_not_neighbor(self):
        grid = np.array([[1, 2], [3, 4]], dtype=np.uint16)
        self.assertEqual(set(edges(grid)), {(1, 2), (1, 3), (2, 4), (3, 4)})
        regions = polygons(grid)
        regions[2] = regions[1]
        with self.assertRaisesRegex(ValueError, "mask mismatch"):
            validate(grid, regions)

    def test_holes_and_multipart(self):
        grid = np.ones((9, 9), dtype=np.uint16)
        grid[1:4, 1:4] = 2
        grid[5:8, 5:8] = 2
        regions = polygons(grid)
        self.assertEqual(len(regions[1].interiors), 2)
        self.assertEqual(regions[2].geom_type, "MultiPolygon")

    def test_only_stroke_is_assigned(self):
        wall = np.zeros((7, 7), dtype=bool)
        wall[1:6, 1:6] = True
        wall[2:5, 2:5] = False
        raw, mask, ids = partition(wall, {})
        self.assertEqual(len(ids), 2)
        np.testing.assert_array_equal(raw == 0, wall)
        np.testing.assert_array_equal(mask[~wall], raw[~wall])
        self.assertEqual(len(polygons(mask)), 2)
        self.assertTrue(mask.all())


class SavedMasks(unittest.TestCase):
    def test_published_review(self):
        import json

        from generate import BASE
        from PIL import Image

        folder = BASE / "v2"

        def read(file):
            return json.loads((folder / file).read_text())

        review = read("review.json")
        raw = np.asarray(Image.open(folder / "selection.png"))
        proposal = np.asarray(Image.open(folder / "partition.png"))
        prior = np.asarray(Image.open(BASE / "v1/selection.png"))
        self.assertEqual(raw.shape, (4381, 4381))
        self.assertEqual(raw.dtype, np.uint16)
        self.assertFalse((proposal == 0).any())
        self.assertEqual(set(map(int, review)), set(np.unique(proposal)))
        self.assertEqual(np.count_nonzero((raw != 0) & (raw != proposal)), 0)
        self.assertEqual(sum(r["area"] for r in review.values()), raw.size)
        self.assertEqual(
            sum(r["measured"] for r in review.values()), np.count_nonzero(raw)
        )
        self.assertEqual(sum(v for i, j, v in read("crosswalk.json")), raw.size)
        sums = np.bincount(prior.ravel())
        current = np.bincount(raw.ravel())
        for i, j, v in read("crosswalk.json"):
            if i == j and i:
                self.assertEqual(v, sums[i])
                self.assertEqual(v, current[j])
        for key, row in review.items():
            x, y = row["label"]
            self.assertEqual(raw[int(y), int(x)], int(key))
            for neighbor in row["neighbors"]:
                self.assertIn(int(key), review[str(neighbor)]["neighbors"])
            if row["water"]:
                self.assertEqual(row["landNeighbors"], [])
