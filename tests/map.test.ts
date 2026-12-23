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
