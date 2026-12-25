import json
import unittest

import numpy as np
from PIL import Image
from provinces import BASE, collect, grouping
from shapely.geometry import box


class Provinces(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = collect()
        cls.rows = cls.index["provinces"]
        cls.ids = cls.index["membership"]

    def test_province_266(self):
        self.assertEqual(self.rows[266]["land"], [176, 420])
        for surface in (266, 176, 420):
            self.assertEqual(self.ids[surface], 266)
        for island in (176, 420):
            self.assertNotIn(island, self.rows)

    def test_examples(self):
        for i in [98, 484, 308, 133]:
            self.assertEqual(self.ids[i], 98)
        self.assertEqual(self.rows[98]["landPixels"], 1782)
        for i in [650, 440, 653]:
            self.assertNotIn(i, self.ids)

    def test_no_group_from_adjacency_or_frame(self):
        water = box(0, 0, 10, 10).difference(box(1, 1, 3, 3))
        rows = {
            1: {"water": True, "flags": ["frame"]},
            2: {"water": False},
            3: {"water": False},
        }
        shapes = {1: water, 2: box(1, 1, 3, 3), 3: box(10, 1, 12, 4)}
        self.assertFalse(grouping(rows, shapes)[1])
        rows[1]["flags"] = []
        self.assertEqual(grouping(rows, shapes)[1], {1: [2]})
        rows[4] = rows[1]
        shapes[4] = water
        with self.assertRaisesRegex(ValueError, "conflicting"):
            grouping(rows, shapes)

    def test_all_surfaces(self):
        folder = BASE / "provinces"
        self.assertEqual(
            json.loads((folder / "index.json").read_text()),
            json.loads(json.dumps(self.index)),
        )
        original = np.asarray(Image.open(BASE / "selection.png"))
        mask = np.asarray(Image.open(folder / "selection.png"))
        lookup = np.zeros(65536, dtype=np.uint16)
        for surface, key in self.ids.items():
            lookup[surface] = key
        self.assertTrue(np.array_equal(lookup[original], mask))
        data = json.loads((BASE / "review.json").read_text())
        self.assertEqual(
            sorted(i for row in self.rows.values() for i in row["land"]),
            sorted(int(k) for k, r in data.items() if not r["water"]),
        )
        for key, row in self.rows.items():
            x, y = map(int, row["label"])
            self.assertEqual(mask[y, x], key)
            self.assertNotIn(key, row["landNeighbors"])
            for n in row["landNeighbors"]:
                self.assertIn(key, self.rows[n]["landNeighbors"])
