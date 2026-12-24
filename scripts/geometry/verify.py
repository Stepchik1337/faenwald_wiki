"""Read-only acceptance checks for the two committed MAP-01 exports."""

import gzip
import json
from hashlib import sha256

import numpy as np
import shapely as geo
from generate import BASE, ROOT, check, identify, validate
from PIL import Image
from scipy import ndimage
from shapely.geometry import shape


def unique(pairs):
    result = {}
    for key, value in pairs:
        check(key not in result, f"duplicate JSON key {key}")
        result[key] = value
    return result


def read(path):
    data = path.read_bytes()
    if path.suffix == ".gz":
        data = gzip.decompress(data)
    return json.loads(data, object_pairs_hook=unique)


def decode(features):
    regions = {}
    for f in features:
        key = f["id"]
        check(
            type(key) is int
            and 0 < key < 65536
            and key not in regions
            and key == f["properties"]["id"],
            f"invalid or duplicate feature ID {key}",
        )
        obj = f["geometry"]
        check(obj["type"] in ("Polygon", "MultiPolygon"), f"unexpected geometry {key}")
        parts = (
            obj["coordinates"]
            if obj["type"] == "MultiPolygon"
            else [obj["coordinates"]]
        )
        # GEOS closes open rings implicitly. Require closure in the stored bytes.
        for rings in parts:
            check(
                rings and all(len(r) >= 4 and r[0] == r[-1] for r in rings),
                f"open ring {key}",
            )
        g = shape(obj)
        # Integer, axis-aligned rings make pixel-centre tests exhaustive even
        # for the measured layer where uncovered stroke pixels are intentional.
        xy = geo.get_coordinates(g)
        check(np.array_equal(xy, np.round(xy)), f"off grid {key}")
        for part in geo.get_parts(g):
            check(part.geom_type == "Polygon", f"non-polygon {key}")
            for ring in geo.get_rings(part):
                steps = np.diff(geo.get_coordinates(ring), axis=0)
                check(not np.any(steps.all(axis=1)), f"diagonal boundary {key}")
        regions[key] = g
    return regions


def check_edges(mask, records):
    # Independently consume every change between adjacent cells, once.
    vertical = mask[:, 1:] != mask[:, :-1]
    horizontal = mask[1:, :] != mask[:-1, :]
    neighbors = {int(k): set() for k in np.unique(mask)}
    h, w = mask.shape
    for a, b, runs in records:
        check(
            type(a) is int
            and type(b) is int
            and a in neighbors
            and b in neighbors
            and a < b
            and b not in neighbors[a]
            and runs,
            f"invalid pair {a}/{b}",
        )
        neighbors[a].add(b)
        neighbors[b].add(a)
        for x, y, u, v in runs:
            check(all(type(n) is int for n in (x, y, u, v)), "non-integer edge")
            if x == u and 0 < x < w and 0 <= y < v <= h:
                pending = vertical[y:v, x - 1]
                left, right = mask[y:v, x - 1], mask[y:v, x]
            elif y == v and 0 < y < h and 0 <= x < u <= w:
                pending = horizontal[y - 1, x:u]
                left, right = mask[y - 1, x:u], mask[y, x:u]
            else:
                raise ValueError(f"invalid edge {a}/{b}")
            check(
                pending.all()
                and (((left == a) & (right == b)) | ((left == b) & (right == a))).all(),
                f"wrong or repeated edge {a}/{b}",
            )
            pending[:] = False
    check(not vertical.any() and not horizontal.any(), "missing edge")
    return neighbors


def crosswalk(old, new, records):
    codes, counts = np.unique((old.astype(np.uint32) << 16) | new, return_counts=True)
    expected = sorted(
        (int(code) >> 16, int(code) & 65535, int(n)) for code, n in zip(codes, counts)
    )
    check(expected == sorted(map(tuple, records)), "incorrect v1/v2 overlap")


def audit(version, registry):
    folder = BASE / f"v{version}"
    metadata = read(folder / "manifest.json")
    source = (
        ROOT
        / "public/world-map"
        / ("borders.png" if version == 1 else "province-mask.png")
    )
    check(
        metadata["version"] == version
        and metadata["threshold"] == 128
        and sha256(source.read_bytes()).hexdigest() == metadata["source"],
        "wrong source",
    )
    raw = np.asarray(Image.open(folder / "selection.png"))
    filled = np.asarray(Image.open(folder / "partition.png"))
    check(
        raw.dtype == filled.dtype == np.uint16
        and raw.shape == filled.shape == (4381, 4381),
        "bad masks",
    )
    check(
        filled.all() and not np.any((raw != 0) & (filled != raw)),
        "gap or changed selection",
    )
    ink = np.asarray(Image.open(source).getchannel("A"))
    rebuilt, ids = identify(ndimage.label(ink < 128)[0], registry)
    check(
        ids == registry and np.array_equal(rebuilt, raw), "selection or registry drift"
    )
    review = read(folder / "review.json")
    labels = set(map(int, review))
    check(
        len(labels) == len(review) == metadata["regions"]
        and metadata["area"] == raw.size
        and metadata["wall"] == int((raw == 0).sum()),
        "manifest mismatch",
    )
    for filename, mask in (("measured", raw), ("polygons", filled)):
        regions = decode(read(folder / (filename + ".json.gz"))["features"])
        check(set(regions) == labels, "missing region")
        validate(mask, regions, include_zero=filename == "polygons")
        for key, g in regions.items():
            row = review[str(key)]
            check(g.contains(geo.Point(row["label"])), f"label outside {key}")
            check(
                row["measured" if filename == "measured" else "area"] == g.area,
                f"wrong area {key}",
            )
    records = read(folder / "edges.json.gz")
    graph = check_edges(filled, records)
    check(len(records) == metadata["pairs"], "pair count")
    for key, adj in graph.items():
        check(sorted(adj) == review[str(key)]["neighbors"], f"neighbor mismatch {key}")
    if version == 2:
        path = folder / "land.png"
        check(
            sha256(path.read_bytes()).hexdigest() == metadata["landSource"],
            "land mask mismatch",
        )
        dry = np.bincount(
            raw[np.asarray(Image.open(path)) > 0], minlength=max(labels) + 1
        )
        for key, adj in graph.items():
            row = review[str(key)]
            count = int(dry[key])
            water = count == 0 if count in (0, row["measured"]) else None
            check(
                row["water"] is water and row["landPixels"] == count,
                f"water mismatch {key}",
            )
            land_edges = sorted(
                n for n in adj if water is False and review[str(n)]["water"] is False
            )
            check(row["landNeighbors"] == land_edges, f"land edge mismatch {key}")
        check(
            sum(len(r["landNeighbors"]) for r in review.values())
            == metadata["landPairs"] * 2,
            "land pair count",
        )
        for marker in read(folder / "observations.json"):
            k, x, y = marker["id"], marker["x"], marker["y"]
            check(
                0 <= x < raw.shape[1]
                and 0 <= y < raw.shape[0]
                and raw[y, x] == k
                and marker in review[str(k)]["markers"],
                "marker mismatch",
            )
    print(
        f"v{version}: {raw.size} pixels, {len(labels)} IDs, {len(records)} edge pairs verified"
    )
    return raw


if __name__ == "__main__":
    history = read(BASE / "registry.json")
    first = audit(1, history)
    second = audit(2, history)
    crosswalk(first, second, read(BASE / "v2/crosswalk.json"))
    print("v1/v2 crosswalk verified")
