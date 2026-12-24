import unittest

import numpy as np
from generate import edges
from verify import check_edges, crosswalk, decode, unique


class ExportChecks(unittest.TestCase):
    def test_duplicates_before_dictionary_conversion(self):
        with self.assertRaisesRegex(ValueError, "duplicate JSON"):
            unique([("12", 1), ("12", 2)])
        item = {
            "id": 12,
            "properties": {"id": 12},
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
            },
        }
        with self.assertRaisesRegex(ValueError, "duplicate feature"):
            decode([item, item])
        item["geometry"]["coordinates"][0][2] = [0.5, 1]
        with self.assertRaisesRegex(ValueError, "off grid"):
            decode([item])

    def test_open_ring_is_not_silently_closed(self):
        item = {
            "id": 5,
            "properties": {"id": 5},
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1]]],
            },
        }
        with self.assertRaisesRegex(ValueError, "open ring"):
            decode([item])

    def test_edge_length_alone_is_insufficient(self):
        grid = np.array([[1, 2], [3, 4]], dtype=np.uint16)
        records = [[a, b, runs] for (a, b), runs in edges(grid).items()]
        self.assertEqual(check_edges(grid, records)[1], {2, 3})
        with self.assertRaisesRegex(ValueError, "missing edge"):
            check_edges(grid, records[1:])
        with self.assertRaisesRegex(ValueError, "invalid pair"):
            check_edges(grid, records + records)
        with self.assertRaisesRegex(ValueError, "wrong or repeated"):
            check_edges(grid, [[1, 4, [[1, 0, 1, 1]]]])
        with self.assertRaisesRegex(ValueError, "invalid edge"):
            check_edges(grid, [[1, 4, [[1, 1, 1, 1]]]])

    def test_crosswalk_rejects_wrong_pair_with_same_area(self):
        old = np.array([[0, 1], [2, 2]], dtype=np.uint16)
        new = np.array([[0, 1], [3, 4]], dtype=np.uint16)
        records = [[0, 0, 1], [1, 1, 1], [2, 3, 1], [2, 4, 1]]
        crosswalk(old, new, records)
        records[2][0] = 1
        with self.assertRaisesRegex(ValueError, "overlap"):
            crosswalk(old, new, records)
