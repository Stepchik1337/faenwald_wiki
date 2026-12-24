"""Offline MAP-01 review geometry. Coordinates are PSD pixel corners, y down."""

import argparse
import gzip
import json
from collections import defaultdict
from hashlib import sha256
from pathlib import Path

import numpy as np
import shapely as geo
from PIL import Image
from rasterio.features import rasterize, shapes
from scipy import ndimage as nd
from shapely.geometry import mapping, shape

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "docs/map-geometry"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def identify(labels, history):
    # Fingerprint occupancy AND absolute position, independent of flood order.
    keys = {}
    for number, window in enumerate(nd.find_objects(labels), 1):
        if window is None:
            continue
        bitmap = labels[window] == number
        bounds = [v for part in window for v in (part.start, part.stop)]
        signature = sha256(
            bytes(str(bounds), "ascii") + np.packbits(bitmap).tobytes()
        ).hexdigest()
        keys[signature] = number
    check(keys, "no open pixels")
    occupied = list(history.values())
    check(
        all(type(i) is int and 0 < i < 65536 for i in occupied)
        and len(set(occupied)) == len(occupied),
        "invalid or duplicate ID",
    )
    registry = history.copy()
    last = max(occupied, default=0)
    for signature in sorted(keys.keys() - registry.keys()):
        last += 1
        check(last <= 65535, "ID overflow")
        registry[signature] = last
    lut = np.zeros(labels.max() + 1, dtype=np.uint16)
    for key, number in keys.items():
        lut[number] = registry[key]
    return lut[labels], registry


def partition(wall, history):
    check(wall.ndim == 2 and wall.dtype == bool, "expected binary walls")
    raw, registry = identify(nd.label(~wall)[0], history)
    # Preserve the measured mask. A separate proposal assigns only stroke pixels.
    nearest = nd.distance_transform_edt(
        wall, return_distances=False, return_indices=True
    )
    proposal = raw.copy()
    proposal[wall] = raw[tuple(nearest[:, wall])]
    check(np.all(proposal), "unassigned cells")
    return raw, proposal, registry


def edges(mask):
    """Run-length encoded pixel edges. Each pair is stored once."""
    pairs = defaultdict(list)
    for vertical, grid in ((True, mask), (False, mask.T)):
        # One scan line per coordinate on the fixed axis.
        for fixed, (a, b) in enumerate(zip(grid.T[:-1], grid.T[1:]), 1):
            varying = np.flatnonzero(a != b)
            if not varying.size:
                continue
            lo, hi = (
                np.minimum(a[varying], b[varying]),
                np.maximum(a[varying], b[varying]),
            )
            starts = np.flatnonzero(
                np.r_[
                    True,
                    (np.diff(varying) != 1) | (np.diff(lo) != 0) | (np.diff(hi) != 0),
                ]
            )
            for start, end in zip(starts, np.r_[starts[1:], varying.size]):
                p, q = int(varying[start]), int(varying[end - 1]) + 1
                pair = int(lo[start]), int(hi[start])
                pairs[pair].append(
                    [fixed, p, fixed, q] if vertical else [p, fixed, q, fixed]
                )
    return pairs


def polygons(mask, include_zero=True):
    groups = defaultdict(list)
    for obj, value in shapes(
        mask, connectivity=4, mask=None if include_zero else mask != 0
    ):
        # Pixel rings may pinch at one vertex. Decompose exactly; never buffer/snap.
        g = shape(obj)
        if not g.is_valid:
            g = geo.make_valid(g)
        stack = [g]
        while stack:
            part = stack.pop()
            if part.geom_type == "Polygon":
                groups[int(value)].append(part)
            elif hasattr(part, "geoms"):
                stack.extend(part.geoms)
    result = {key: geo.normalize(geo.union_all(parts)) for key, parts in groups.items()}
    validate(mask, result, include_zero)
    return result


def validate(mask, regions, include_zero=True):
    counts = np.bincount(mask.ravel())
    check(
        set(regions) == set(np.flatnonzero(counts)) - (set() if include_zero else {0}),
        "missing IDs",
    )
    for key, geom in regions.items():
        check(
            geom.geom_type in ("Polygon", "MultiPolygon")
            and geom.is_valid
            and geom.area == counts[key],
            f"invalid geometry or area {key}",
        )
    rebuilt = rasterize(
        [(g, k) for k, g in regions.items()], out_shape=mask.shape, dtype="uint16"
    )
    check(np.array_equal(mask, rebuilt), "mask mismatch")
    # Integer horizontal/vertical rings, exact area and round trip establish coverage.
    if not include_zero:
        return
    bounds = geo.box(0, 0, mask.shape[1], mask.shape[0])
    check(geo.union_all(list(regions.values())).equals(bounds), "gap or overlap")


def write(path, data):
    if path.suffix == ".gz":
        payload = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
        path.write_bytes(gzip.compress(payload, mtime=0))
    else:
        path.write_text(json.dumps(data, sort_keys=True, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", type=int, default=1)
    parser.add_argument("--provinces", type=Path)
    parser.add_argument("--sha256")
    args = parser.parse_args()
    version = args.version
    if version == 2 and args.provinces is None:
        args.provinces = ROOT / "public/world-map/province-mask.png"
        args.sha256 = "e1650bb47aacaf893d7482ce155fd4d9b7a663bc475795d5dd921cf74091492e"
    check(
        version >= 1 and (version == 1) == (args.provinces is None),
        "v1 uses MAP-00; later versions require --provinces",
    )
    manifest = json.loads((ROOT / "docs/map-manifest.json").read_text())
    source = args.provinces or ROOT / "public/world-map/borders.png"
    digest = sha256(source.read_bytes()).hexdigest()
    check(
        digest
        == (
            args.sha256
            if args.provinces
            else manifest["assets"]["borders.png"]["sha256"]
        ),
        "unverified input",
    )
    rgba = np.asarray(Image.open(source))
    check(
        rgba.dtype == np.uint8 and Image.open(source).mode == "RGBA", "expected RGBA8"
    )
    check(rgba.shape == (manifest["height"], manifest["width"], 4), "size mismatch")
    alpha = rgba[:, :, 3]
    wall = alpha >= 128
    out = BASE / f"v{version}"
    if (out / "manifest.json").exists():
        check(
            json.loads((out / "manifest.json").read_text())["source"] == digest,
            "use new version",
        )
    prior = BASE / f"v{version - 1}" / "selection.png"
    check(version == 1 or prior.exists(), "previous version missing")
    out.mkdir(parents=True, exist_ok=True)
    registry = BASE / "registry.json"
    check(
        registry.exists() or (version == 1 and not (out / "manifest.json").exists()),
        "missing registry",
    )
    previous = json.loads(registry.read_text()) if registry.exists() else {}
    raw, mask, ids = partition(wall, previous)
    if (out / "selection.png").exists():
        check(
            np.array_equal(raw, np.asarray(Image.open(out / "selection.png"))),
            "version ID drift",
        )
    if version > 1:
        old = np.asarray(Image.open(prior))
        check(old.shape == raw.shape, "version extent mismatch")
        check(
            set(np.unique(old)) - {0} <= set(previous.values()), "unknown historical ID"
        )
        pairs, counts = np.unique(
            (old.astype(np.uint32) << 16) | raw, return_counts=True
        )
        write(
            out / "crosswalk.json",
            [[int(v) >> 16, int(v) & 65535, int(n)] for v, n in zip(pairs, counts)],
        )
    measured = polygons(raw, False)
    write(
        out / "measured.json.gz",
        {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "id": k,
                    "properties": {"id": k},
                    "geometry": mapping(g),
                }
                for k, g in sorted(measured.items())
            ],
        },
    )
    regions = polygons(mask)
    shared = edges(mask)
    adjacent = defaultdict(list)
    for (a, b), runs in shared.items():
        length = sum(x2 - x1 + y2 - y1 for x1, y1, x2, y2 in runs)
        check(
            regions[a].boundary.intersection(regions[b].boundary).length == length,
            f"edge mismatch {a}/{b}",
        )
        adjacent[a].append(b)
        adjacent[b].append(a)
    exterior = set(np.unique(np.r_[mask[0], mask[-1], mask[:, 0], mask[:, -1]]))
    uncertain = set(np.unique(mask[alpha > 250])) if version == 1 else set()
    areas = np.bincount(raw.ravel())
    review = {}
    features = []
    for key, g in sorted(regions.items()):
        # Pick an interior pixel in the original free space, never on a stroke.
        left, top, right, bottom = map(int, g.bounds)
        local = raw[top:bottom, left:right] == key
        distance = nd.distance_transform_edt(np.pad(local, 1))
        y, x = np.unravel_index(distance.argmax(), distance.shape)
        point = [int(x) + left - 0.5, int(y) + top - 0.5]
        check(
            measured[key].contains(geo.Point(point)) and g.contains(geo.Point(point)),
            f"label outside {key}",
        )
        flags = []
        if key in exterior:
            flags.append("frame")
        if key in uncertain:
            flags.append("imperial-overlay")
        if areas[key] < 50:
            flags.append("small")
        if g.geom_type == "MultiPolygon":
            flags.append("multipart")
        review[str(key)] = {
            "label": point,
            "area": int(g.area),
            "measured": int(areas[key]),
            "flags": flags,
            "neighbors": sorted(adjacent[key]),
            "water": None,
            "island": None,
            "strait": None,
            "ambiguous": True,
        }
        features.append(
            {
                "type": "Feature",
                "id": key,
                "properties": {"id": key},
                "geometry": mapping(g),
            }
        )
    for name, array in (("selection", raw), ("partition", mask)):
        Image.fromarray(array).save(out / (name + ".png"))
    write(out / "polygons.json.gz", {"type": "FeatureCollection", "features": features})
    write(
        out / "edges.json.gz", [[a, b, runs] for (a, b), runs in sorted(shared.items())]
    )
    if version == 2:
        land_file = out / "land.png"
        check(
            sha256(land_file.read_bytes()).hexdigest()
            == "6bf594c687a598a1b0b3bad43eaba148aa2d6aa1dab1b1b55368dbea651ae794",
            "unknown land mask",
        )
        land = np.asarray(Image.open(land_file)) > 0
        counts = np.bincount(raw[land], minlength=len(areas))
        for key in regions:
            row = review[str(key)]
            row["landPixels"] = int(counts[key])
            row["water"] = (
                bool(counts[key] == 0) if counts[key] in (0, areas[key]) else None
            )
            if row["water"] is None:
                row["flags"].append("mixed")
            row["ambiguous"] = bool(row["flags"])
    observations = out / "observations.json"
    if observations.exists():
        for obs in json.loads(observations.read_text()):
            k, x, y, kind = obs["id"], obs["x"], obs["y"], obs["kind"]
            check(
                kind in ("water", "island", "strait")
                and 0 <= x < raw.shape[1]
                and 0 <= y < raw.shape[0]
                and raw[y, x] == k,
                "observation mismatch",
            )
            row = review[str(k)]
            if kind == "water" and version == 2:
                check(row["water"] is True, "water observation mismatch")
            else:
                row[kind] = "candidate"
            if version == 2:
                row.setdefault("markers", []).append(obs)
    if version == 2:
        for key, row in review.items():
            if (
                row["water"] is False
                and row["neighbors"]
                and all(review[str(n)]["water"] is True for n in row["neighbors"])
            ):
                row["island"] = "candidate"
            row["landNeighbors"] = [
                n
                for n in row["neighbors"]
                if row["water"] is False and review[str(n)]["water"] is False
            ]
    write(out / "review.json", review)
    write(registry, ids)
    stats = {
        "version": version,
        "source": digest,
        "stage": "review",
        "threshold": 128,
        "regions": len(regions),
        "pairs": len(shared),
        "wall": int(wall.sum()),
        "area": mask.size,
        "flags": {
            flag: sum(flag in item["flags"] for item in review.values())
            for flag in ["frame", "imperial-overlay", "small", "multipart"]
        },
    }
    if version == 2:
        stats["landSource"] = sha256(land_file.read_bytes()).hexdigest()
        stats["water"] = sum(row["water"] is True for row in review.values())
        stats["land"] = sum(row["water"] is False for row in review.values())
        stats["islandCandidates"] = sum(bool(row["island"]) for row in review.values())
        stats["landPairs"] = (
            sum(len(row["landNeighbors"]) for row in review.values()) // 2
        )
    write(out / "manifest.json", stats)
    print(stats)


if __name__ == "__main__":
    main()
