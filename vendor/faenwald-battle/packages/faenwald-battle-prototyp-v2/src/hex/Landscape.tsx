import { signal, computed } from "@preact/signals-react";
import { useSignals } from "@preact/signals-react/runtime";
import { memo, useEffect, useId } from "react";
import { grid, terrainOf, type Terrain } from "../state/grid-state";
import { hexPoints, HEX_SIZE as R } from "./hex-layout";
import { texture, groups, roadMask, root, suffix } from "./topographic";
import styles from "./hex-grid.module.css";

const shape = hexPoints(R);
const images = new Map<string, Promise<HTMLImageElement>>();
function preload(url: string) {
  const cached = images.get(url);
  if (cached) return cached;
  const image = new Image();
  image.src = root + url;
  const ready = image.decode().then(() => image);
  images.set(url, ready);
  return ready;
}

// A horizontal SVG path has zero bounding-box height. Give its blur filter
// the full canvas in user units so east/west connections do not disappear.
async function maskImage(bits: number) {
  const response = await fetch(root + "roads/mask_" + suffix(bits) + ".svg");
  if (!response.ok) throw Error("Маска дороги");
  const source = (await response.text()).replace(
    /<filter id="soft"[^>]*>/,
    '<filter id="soft" filterUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">',
  );
  const url = URL.createObjectURL(
    new Blob([source], { type: "image/svg+xml" }),
  );
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Offscreen only. The bounded cache holds one reusable transparent image per mask.
async function overlay(bits: number) {
  const [surface, alpha] = await Promise.all([
    preload("textures/road_material_01.webp"),
    maskImage(bits),
  ]);
  const buffer = document.createElement("canvas");
  buffer.width = buffer.height = 512;
  const ctx = buffer.getContext("2d");
  if (!ctx) throw Error("Canvas");
  ctx.drawImage(surface, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(alpha, 0, 0);
  return new Promise<string>((ok, fail) =>
    buffer.toBlob((blob) => (blob ? ok(URL.createObjectURL(blob)) : fail())),
  );
}
function asset(load: () => Promise<string>) {
  const src = signal("");
  let started = false;
  return {
    src,
    start: () => {
      if (!started) {
        started = true;
        void load()
          .then((url) => {
            src.value = url;
          })
          .catch(() => {
            src.value = "error";
          });
      }
    },
  };
}
const assets = new Map<string, ReturnType<typeof asset>>();
function useAsset(id: string, bits?: number) {
  const name = bits === undefined ? id : "mask-" + bits;
  let entry = assets.get(name);
  if (!entry) {
    entry = asset(() =>
      bits === undefined
        ? preload("textures/" + id + ".webp").then((i) => i.src)
        : overlay(bits),
    );
    assets.set(name, entry);
  }
  useEffect(entry.start, [entry]);
  return entry.src.value;
}
const imageBounds = { x: -R, y: -R, width: 2 * R, height: 2 * R };
const Road = memo(function Road({ bits }: { bits: number }) {
  useSignals();
  const src = useAsset("", bits);
  if (src === "error")
    return <polygon className={styles.path} points={shape} />;
  return src ? <image {...imageBounds} href={src} data-overlay={bits} /> : null;
});
const Tile = memo(function Tile({
  x,
  y,
  id,
  t,
  bits,
  clip,
  cell,
}: {
  x: number;
  y: number;
  id: string;
  t: Terrain;
  bits: number;
  clip: string;
  cell: string;
}) {
  useSignals();
  const src = useAsset(id);
  const ready = src && src !== "error";
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-tile={cell}
      data-texture={id}
      data-road={t === "path" ? bits : undefined}
      data-ready={ready ? "yes" : src || "loading"}
    >
      <polygon
        points={shape}
        className={styles[t]}
        shapeRendering="crispEdges"
      />
      {ready && (
        <g clipPath={clip}>
          <image {...imageBounds} href={src} />
          {t === "path" &&
            (bits ? (
              <Road bits={bits} />
            ) : (
              <circle r={7} fill="#b48650" stroke="#432e19" strokeWidth={2} />
            ))}
        </g>
      )}
    </g>
  );
});
const tiles = computed(() =>
  grid.cells.map(({ x, y, key, col, row }) => {
    const t = terrainOf(key);
    return {
      x,
      y,
      cell: key,
      t,
      id: texture(t, key),
      bits: t === "path" ? roadMask(col, row, terrainOf) : 0,
    };
  }),
);
export const Landscape = memo(function Landscape() {
  useSignals();
  const id = "terrain-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <polygon points={shape} />
        </clipPath>
      </defs>
      {tiles.value.map((tile) => (
        <Tile key={tile.cell} {...tile} clip={"url(#" + id + ")"} />
      ))}
    </g>
  );
});
export function Swatch({ terrain }: { terrain: Terrain }) {
  useSignals();
  const src = useAsset(
    terrain === "path" ? "road_material_01" : groups[terrain][0] + "_01",
  );
  return (
    <i
      style={{
        backgroundColor: "var(--map-" + terrain + ")",
        backgroundImage:
          src && src !== "error" ? "url(" + src + ")" : undefined,
      }}
    />
  );
}
