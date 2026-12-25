"""Generate a self-contained offline review from the measured pixel rings."""

import base64
import gzip
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
folder = root / "docs/map-geometry/v2"
items = json.loads(gzip.decompress((folder / "measured.json.gz").read_bytes()))[
    "features"
]
paths = []
for f in items:
    geom = f["geometry"]
    parts = geom["coordinates"]
    if geom["type"] == "Polygon":
        parts = [parts]
    d = "".join(
        "M" + " ".join(f"{int(x)},{int(y)}" for x, y in ring) + "Z"
        for part in parts
        for ring in part
    )
    paths.append(f'<path id="p{f["id"]}" data-key="{f["id"]}" d="{d}"/>')
template = Path(__file__).with_name("review.html").read_text()
assets = root / "public/world-map"
tiles = []
for x in range(0, 4381, 1024):
    for y in range(0, 4381, 1024):
        content = (assets / f"physical-{x}-{y}.png").read_bytes()
        tiles.append([x, y, base64.b64encode(content).decode()])
result = (
    template.replace("{{paths}}", "".join(paths))
    .replace(
        "{{ink}}",
        base64.b64encode(
            (root / "public/world-map/province-mask.png").read_bytes()
        ).decode(),
    )
    .replace("REVIEW_DATA", (folder / "review.json").read_text())
    .replace("TILE_DATA", json.dumps(tiles))
    .replace("PROVINCE_INDEX", (folder / "provinces/index.json").read_text())
)
Path(sys.argv[1]).write_text(result)
