"""Read only the two approved visible layer masks from the MAP-00 original."""

import json
import sys
from hashlib import sha256
from pathlib import Path

import numpy as np
from PIL import Image
from psd_tools import PSDImage

root = Path(__file__).resolve().parents[2]
manifest = json.loads((root / "docs/map-manifest.json").read_text())
source = Path(sys.argv[1])
if sha256(source.read_bytes()).hexdigest() != manifest["sha256"]:
    raise ValueError("unapproved PSD")
psd = PSDImage.open(source)
province = psd[3]
land = psd[1][1][0]
if (
    (
        province.name,
        province.layer_id,
        province.opacity,
        province.fill_opacity,
        land.name,
    )
    != ("Провки", 9193, 255, 250, "Земля")
    or not province.is_visible()
    or not land.is_visible()
):
    raise ValueError("layer mismatch")


def alpha(layer):
    x, y, r, b = layer.bbox
    data = np.asarray(layer.topil())
    if data.shape != (b - y, r - x, 4):
        raise ValueError("expected RGBA8")
    if layer is province and np.any(data[data[:, :, 3] > 0, :3]):
        raise ValueError("unexpected provincial ink")
    mask = np.zeros((psd.height, psd.width), dtype=np.uint8)
    mask[y:b, x:r] = (data[:, :, 3].astype(np.uint16) * layer.fill_opacity + 127) // 255
    return mask


ink = alpha(province)
folder = root / "public/world-map"
original = np.asarray(Image.open(folder / "borders.png"))[:, :, 3]
# The Photoshop stroke extends beyond the bounding box of the upper layer.
delta = ink != original
delta[910:2065, 1150:2660] = False
if delta.any():
    raise ValueError("MAP-00 alpha mismatch")
rgba = np.zeros((*ink.shape, 4), dtype=np.uint8)
rgba[:, :, 3] = ink
Image.fromarray(rgba).save(folder / "province-mask.png")
dest = root / "docs/map-geometry/v2"
dest.mkdir(exist_ok=True, parents=True)
Image.fromarray(alpha(land)).save(dest / "land.png")
print("province pixels", np.count_nonzero(ink))
