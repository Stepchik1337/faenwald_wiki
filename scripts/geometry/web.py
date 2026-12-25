"""Export measured rings for hit testing, keeping water out of the land fill."""

import gzip
import json
from pathlib import Path

root = Path(__file__).resolve().parents[2]
folder = root / "docs/map-geometry/v2"
index = json.loads((folder / "provinces/index.json").read_text())
review = json.loads((folder / "review.json").read_text())
features = json.loads(gzip.decompress((folder / "measured.json.gz").read_bytes()))
paths = {}
for feature in features["features"]:
    geom = feature["geometry"]
    parts = (
        geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    )
    paths[feature["id"]] = "".join(
        "M" + " ".join(f"{int(x)},{int(y)}" for x, y in ring) + "Z"
        for part in parts
        for ring in part
    )

rows = []
for key, province in index["provinces"].items():
    parts = [review[str(i)] for i in province["parts"]]
    filters = {flag for r in parts for flag in r["flags"]}
    for flag in ("water", "island", "strait", "ambiguous"):
        if any(r[flag] for r in parts):
            filters.add(flag)
    if any(r["measured"] == 1 for r in parts):
        filters.add("single")
    rows.append(
        {
            "id": int(key),
            "label": province["label"],
            "area": province["landPixels"],
            "land": "".join(paths[i] for i in province["land"]),
            "water": paths[int(key)] if len(parts) > 1 else "",
            "count": len(province["land"]),
            "filters": sorted(filters),
            "neighbors": province["landNeighbors"],
        }
    )
for key, r in review.items():
    if key in index["membership"]:
        continue
    flags = set(r["flags"]) | {"water"}
    if r["ambiguous"]:
        flags.add("ambiguous")
    if r["measured"] == 1:
        flags.add("single")
    if r["strait"]:
        flags.add("strait")
    rows.append(
        {
            "id": int(key),
            "label": r["label"],
            "area": 0,
            "land": "",
            "water": paths[int(key)],
            "count": 0,
            "filters": sorted(flags),
            "neighbors": [],
        }
    )
asset = root / "public/world-map/provinces-v2.json"
asset.write_text(
    json.dumps({"rows": rows, "ids": index["membership"]}, separators=(",", ":")) + "\n"
)
