import { createHash } from "node:crypto";
export const sha = (b) => createHash("sha256").update(b).digest("hex");
export const expected =
  "a9ffa839090afa5b7a0e048d854995473120a8627e1c3d197b09fef6e0d59635";
// Reject other editions before reading offsets. This is a pinned import, not a general PSD parser.
export function audit(b) {
  if (sha(b) !== expected) throw Error("Unexpected Karta.psd SHA-256");
  const width = b.readUInt32BE(18),
    height = b.readUInt32BE(14);
  let p = 26;
  function u() {
    const v = b.readUInt32BE(p);
    p += 4;
    return v;
  }
  function h() {
    const v = b.readUInt16BE(p);
    p += 2;
    return v;
  }
  function str(n) {
    p += n;
    return b.toString("latin1", p - n, p);
  }
  function skip(n) {
    p += n;
  }
  skip(u());
  const end = u() + p;
  let dpi,
    icc = null;
  while (p < end) {
    skip(4);
    const id = h(),
      l = b[p] + 1;
    skip(l + (l % 2));
    const n = u();
    if (id === 1039) icc = sha(b.subarray(p, p + n));
    if (id === 1005)
      dpi = [b.readUInt32BE(p) / 65536, b.readUInt32BE(p + 8) / 65536];
    skip(n + (n % 2));
  }
  const offset = u() + p,
    layerEnd = u() + p,
    count = h(),
    layers = [];
  for (let i = 0; i < count; i++) {
    const bounds = [u() | 0, u() | 0, u() | 0, u() | 0],
      channels = Array.from({ length: h() }, () => ({
        id: (h() << 16) >> 16,
        bytes: u(),
      }));
    const blend = str(8).slice(4),
      opacity = b[p],
      clip = b[p + 1],
      visible = !(b[p + 2] & 2);
    skip(4);
    const stop = u() + p,
      mask = u();
    skip(mask);
    skip(u());
    skip(Math.ceil((b[p] + 1) / 4) * 4);
    let name = "",
      id,
      section = 0,
      effects = false;
    while (p + 12 <= stop) {
      skip(4);
      const k = str(4),
        size = u();
      if (k === "luni")
        name = Buffer.from(b.subarray(p + 4, p + 4 + b.readUInt32BE(p) * 2))
          .swap16()
          .toString("utf16le");
      if (k === "lyid") id = b.readUInt32BE(p);
      if (k === "lsct") section = b.readUInt32BE(p);
      if (k === "lfx2") effects = true;
      skip(size + (size % 2));
    }
    p = stop;
    layers.push({
      index: i,
      name,
      id,
      section,
      bounds,
      blend,
      opacity,
      clip,
      visible,
      effects,
      maskBytes: mask,
      channels,
    });
  }
  for (const layer of layers)
    for (const channel of layer.channels) {
      channel.sha256 = sha(b.subarray(p, p + channel.bytes));
      skip(channel.bytes);
    }
  if (
    p > layerEnd ||
    layers[93].name !== "Провки" ||
    layers[94].name !== "Граница Фенвальда" ||
    layers[92].visible
  )
    throw Error("Unexpected stack");
  const rgb = composite(b, offset, width, height);
  return {
    rgb,
    metadata: {
      file: "Karta.psd",
      bytes: b.length,
      sha256: expected,
      width,
      height,
      mode: "RGB",
      bits: b.readUInt16BE(22),
      channels: b.readUInt16BE(12),
      alpha: false,
      icc,
      dpi,
      origin: "top-left",
      axes: "x right, y down",
      scale: 1,
      order: "bottom-to-top",
      bounds: "top,left,bottom,right",
      layers,
      compositeRGB: sha(rgb),
    },
  };
}
function composite(b, p, width, height) {
  if (b.readUInt16BE(p) !== 1) throw Error("Expected RLE");
  const rgb = Buffer.alloc(width * height * 3);
  let pos = p + 2 + 6 * height;
  for (let row = 0; row < height * 3; row++) {
    const stop = pos + b.readUInt16BE(p + 2 + row * 2);
    let j = (row % height) * width * 3 + Math.floor(row / height),
      start = j;
    while (pos < stop) {
      const ct = b.readInt8(pos++);
      if (ct >= 0) {
        for (let i = 0; i <= ct; i++, j += 3) rgb[j] = b[pos++];
      } else if (ct !== -128) {
        const v = b[pos++];
        for (let i = 0; i < 1 - ct; i++, j += 3) rgb[j] = v;
      }
    }
    if (pos !== stop || j - start !== width * 3)
      throw Error("Bad PSD row " + row);
  }
  return rgb;
}
export function compare(reference, physical, borders) {
  if (
    reference.length !== physical.length ||
    reference.length * 4 !== borders.length * 3
  )
    throw Error("Mismatched geometry");
  let max = 0,
    changed = 0,
    outside = 0,
    count = 0;
  for (let i = 0, j = 0; i < reference.length; i += 3, j += 4) {
    const alpha = borders[j + 3];
    if (alpha) count++;
    let err = 0;
    for (let c = 0; c < 3; c++)
      err = Math.max(
        err,
        Math.abs(
          reference[i + c] -
            Math.round(
              (borders[j + c] * alpha + physical[i + c] * (255 - alpha)) / 255,
            ),
        ),
      );
    if (err) {
      changed++;
      if (!alpha) outside++;
      max = Math.max(max, err);
    }
  }
  return { max, changed, outside, count };
}
export function rectangles(width, height, size) {
  if (![width, height, size].every((n) => Number.isSafeInteger(n) && n > 0))
    throw Error("Invalid geometry");
  const list = [];
  for (let top = 0; top < height; top += size)
    for (let left = 0; left < width; left += size)
      list.push({
        left,
        top,
        width: Math.min(size, width - left),
        height: Math.min(size, height - top),
      });
  return list;
}
