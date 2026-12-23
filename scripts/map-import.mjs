import fs from "node:fs/promises";
import sharp from "sharp";
import { audit, sha, compare, rectangles } from "./map-psd.mjs";
const source = ".tools/map/",
  out = "public/world-map/";
const { metadata, rgb } = audit(await fs.readFile(source + "input.psd"));
const { width, height } = metadata;
async function read(name, channels) {
  const file = await fs.readFile(source + name + ".png");
  const m = await sharp(file).metadata();
  if (
    m.width !== width ||
    m.height !== height ||
    m.channels !== channels ||
    m.hasProfile ||
    m.depth !== "uchar"
  )
    throw Error("Unexpected PNG " + name);
  // Photoshop embeds changing timestamps. Re-encode just the original samples.
  const pixels = await sharp(file).raw().toBuffer();
  const clean = await sharp(pixels, { raw: { width, height, channels } })
    .png()
    .toBuffer();
  if (!(await sharp(clean).raw().toBuffer()).equals(pixels))
    throw Error("PNG mismatch " + name);
  return { file: clean, pixels };
}
const ref = await read("reference", 3),
  base = await read("physical", 3),
  overlay = await read("borders", 4);
if (!ref.pixels.equals(rgb))
  throw Error("Photoshop export differs from stored composite");
const diff = compare(rgb, base.pixels, overlay.pixels);
if (diff.max > 1 || diff.outside || !diff.count)
  throw Error("Unexpected layer difference");
const tileSize = 1024,
  tiles = rectangles(width, height, tileSize);
const manifest = {
  ...metadata,
  photoshop: (await fs.readFile(source + "photoshop.txt", "utf8"))
    .split(/\r?\n/)
    .find((x) => x.includes("Photoshop"))
    ?.trim(),
  tileSize,
  diff,
  assets: {},
  exports: {},
};
await fs.mkdir(out, { recursive: true });
await fs.mkdir(source + "export", { recursive: true });
async function asset(name, file) {
  await fs.writeFile(out + name, file);
  manifest.assets[name] = { sha256: sha(file), bytes: file.length };
}
for (const [name, img] of Object.entries({
  reference: ref,
  physical: base,
  borders: overlay,
})) {
  await fs.writeFile(source + "export/" + name + ".png", img.file);
  manifest.exports[name] = {
    sha256: sha(img.file),
    pixels: sha(img.pixels),
    channels: name === "borders" ? 4 : 3,
  };
  if (name === "borders") {
    await asset("borders.png", img.file);
    continue;
  }
  const raw = { width, height, channels: 3 };
  await asset(
    name + "-overview.png",
    await sharp(img.pixels, { raw }).resize(1096).png().toBuffer(),
  );
  const reassembled = Buffer.alloc(rgb.length);
  for (const rect of tiles) {
    const key = name + "-" + rect.left + "-" + rect.top + ".png";
    const png = await sharp(img.pixels, { raw }).extract(rect).png().toBuffer();
    await asset(key, png);
    const decoded = await sharp(await fs.readFile(out + key))
      .raw()
      .toBuffer();
    for (let i = 0; i < rect.height; i++)
      decoded.copy(
        reassembled,
        ((rect.top + i) * width + rect.left) * 3,
        i * rect.width * 3,
        (i + 1) * rect.width * 3,
      );
  }
  if (!reassembled.equals(img.pixels)) throw Error("Tile mismatch " + name);
}
await fs.writeFile(
  "docs/map-manifest.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log({ tiles: tiles.length, diff, reference: metadata.compositeRGB });
