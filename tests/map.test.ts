import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { audit, compare, rectangles, sha } from "../scripts/map-psd.mjs";
import manifest from "../docs/map-manifest.json";
it("rejects foreign originals and invalid geometry", () => {
  expect(() => audit(Buffer.from("8BPS"))).toThrow(/SHA/);
  expect(() => rectangles(10, 10, 0)).toThrow();
  expect(() =>
    compare(Buffer.alloc(3), Buffer.alloc(3), Buffer.alloc(3)),
  ).toThrow();
  expect(
    compare(Buffer.from([0, 1, 1]), Buffer.alloc(3), Buffer.alloc(4)),
  ).toMatchObject({ outside: 1 });
});
it("reconstructs both original rasters across every tile boundary", async () => {
  const { width, height, tileSize, exports, assets } = manifest;
  const read = (key: string) => readFileSync("public/world-map/" + key);
  for (const [key, value] of Object.entries(assets))
    expect(sha(read(key)), key).toBe(value.sha256);
  const rects = rectangles(width, height, tileSize);
  expect(rects.at(-1)).toMatchObject({ width: 285, height: 285 });
  const pixels = async (name: "reference" | "physical") => {
    const image = await sharp({
      create: { width, height, channels: 3, background: "black" },
    })
      .composite(
        rects.map(({ left, top }) => ({
          left,
          top,
          input: read(name + "-" + left + "-" + top + ".png"),
        })),
      )
      .removeAlpha()
      .raw()
      .toBuffer();
    expect(sha(image)).toBe(exports[name].pixels);
    return image;
  };
  expect(exports.reference.pixels).toBe(manifest.compositeRGB);
  const overlay = await sharp(read("borders.png")).raw().toBuffer();
  expect(
    compare(await pixels("reference"), await pixels("physical"), overlay),
  ).toEqual(manifest.diff);
});
it("MAP-01 displays only visible black province ink and preserves the original", async () => {
  const pixels = (name: string) =>
    sharp("public/world-map/" + name + ".png")
      .raw()
      .toBuffer();
  const src = await pixels("borders"),
    mask = await pixels("province-mask");
  expect(mask.length).toBe(src.length);
  expect(sha(mask)).toBe(
    "c68f905de21e2d051d9e5322d3277212452aa137f91e53ea748b20d36eb0684b",
  );
  let outside = 0,
    ink = 0;
  for (let i = 0; i < mask.length; i += 4) {
    const pixel = i / 4,
      x = pixel % manifest.width,
      y = Math.floor(pixel / manifest.width);
    if (
      (x < 1150 || x >= 2660 || y < 910 || y >= 2065) &&
      src[i + 3] !== mask[i + 3]
    )
      outside++;
    if (mask[i + 3]) ink++;
  }
  expect(outside).toBe(0);
  expect(ink).toBe(826505);
});
