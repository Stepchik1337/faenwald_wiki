"""Semantic province selection above the unchanged surface IDs."""

import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import Polygon, shape

BASE = Path(__file__).resolve().parents[2] / "docs/map-geometry/v2"


def grouping(rows, regions):
    """Only a hole in bounded water can enclose an island. Adjacency alone is insufficient."""
    dry = {i for i, r in rows.items() if r["water"] is False}
    membership = {i: i for i in dry}
    groups = {}
    for i, r in rows.items():
        if r["water"] is not True or "frame" in r["flags"]:
            continue
        water = regions[i]
        parts = water.geoms if water.geom_type == "MultiPolygon" else [water]
        rings = [Polygon(h) for part in parts for h in part.interiors]
        if not rings:
            continue
        islands = sorted(j for j in dry if any(h.covers(regions[j]) for h in rings))
        if not islands:
            continue
        for j in islands:
            if membership[j] != j:
                raise ValueError(f"conflicting island {j}")
            membership[j] = i
        membership[i] = i
        groups[i] = islands
    return membership, groups


def collect(folder=BASE):
    rows = {
        int(k): r for k, r in json.loads((folder / "review.json").read_text()).items()
    }
    features = json.loads(gzip.decompress((folder / "measured.json.gz").read_bytes()))[
        "features"
    ]
    regions = {f["id"]: shape(f["geometry"]) for f in features}
    if len(features) != len(regions) or rows.keys() != regions.keys():
        raise ValueError("invalid inventory")
    membership, groups = grouping(rows, regions)
    records = {}
    for key in sorted(set(membership.values())):
        land = groups.get(key, [key])
        parts = ([key] if key in groups else []) + land
        neighbors = sorted(
            {membership[n] for j in land for n in rows[j]["landNeighbors"]} - {key}
        )
        records[key] = {
            "parts": parts,
            "land": land,
            "landPixels": sum(rows[j]["landPixels"] for j in land),
            "label": rows[max(land, key=lambda j: rows[j]["landPixels"])]["label"],
            "landNeighbors": neighbors,
        }
    return {"surfaceVersion": 2, "membership": membership, "provinces": records}


if __name__ == "__main__":
    result = collect()
    dest = BASE / "provinces"
    dest.mkdir(exist_ok=True)
    (dest / "index.json").write_text(
        json.dumps(result, indent=2, sort_keys=True) + "\n"
    )
    raw = np.asarray(Image.open(BASE / "selection.png"))
    lut = np.zeros(65536, dtype=np.uint16)
    for surface, key in result["membership"].items():
        lut[surface] = key
    Image.fromarray(lut[raw]).save(dest / "selection.png")
    print(
        len(result["provinces"]),
        {k: r["land"] for k, r in result["provinces"].items() if len(r["parts"]) > 1},
    )
