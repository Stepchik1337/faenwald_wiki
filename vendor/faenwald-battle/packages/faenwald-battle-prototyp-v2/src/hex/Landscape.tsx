import { signal, computed } from "@preact/signals-react";
import { useSignals } from "@preact/signals-react/runtime";
import { memo, useEffect, useId } from "react";
import { grid, terrainOf, type Terrain } from "../state/grid-state";
import { depth, feather, half, shoreline, forestEdge } from "./biomes";
import { hexRegionOutline, hexPoints, HEX_SIZE as R } from "./hex-layout";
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
function useAsset(id: string, bits?: number, raw = false) {
  const name = bits === undefined ? (raw ? "raw-" : "") + id : "mask-" + bits;
  let entry = assets.get(name);
  if (!entry) {
    entry = asset(() =>
      bits === undefined
        ? preload("textures/" + id + ".webp").then((i) =>
            raw ? i.src : feather(i, id),
          )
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
const stampBounds = { x: -half, y: -half, width: 2 * half, height: 2 * half };
type TileData = {
  x: number;
  y: number;
  id: string;
  t: Terrain;
  bits: number;
  cell: string;
};
const Ground = memo(function Ground({ x, y, id, t, cell }: TileData) {
  useSignals();
  const src = useAsset(id);
  const ready = src && src !== "error";
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-tile={t === "path" ? undefined : cell}
      data-texture={t === "path" ? undefined : id}
      data-ready={t === "path" ? undefined : ready ? "yes" : src || "loading"}
    >
      {ready ? (
        <image {...stampBounds} href={src} />
      ) : (
        <polygon
          points={shape}
          className={styles[t]}
          shapeRendering="crispEdges"
        />
      )}
    </g>
  );
});
const Track = memo(function Track({
  x,
  y,
  id,
  cell,
  bits,
  clip,
}: TileData & { clip: string }) {
  useSignals();
  const src = useAsset(id);
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-tile={cell}
      data-texture={id}
      data-ready={src === "error" ? src : src ? "yes" : "loading"}
      data-road={bits}
      clipPath={clip}
    >
      {bits ? (
        <Road bits={bits} />
      ) : (
        <circle r={7} fill="#b48650" stroke="#432e19" strokeWidth={2} />
      )}
    </g>
  );
});
const Undercoat = memo(function Undercoat({ cell, x, y }: TileData) {
  useSignals();
  const src = useAsset(texture("plain", cell));
  return src && src !== "error" ? (
    <image {...stampBounds} transform={`translate(${x} ${y})`} href={src} />
  ) : null;
});
const Fringe = memo(function Fringe({
  path,
  id,
}: {
  path: string;
  id: string;
}) {
  useSignals();
  const src = useAsset("forest_01", undefined, true);
  if (!src || src === "error") return null;
  return (
    <g data-fringe="">
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width={108} height={108}>
          <image href={src} width={108} height={108} />
        </pattern>
      </defs>
      <path
        d={path}
        transform="translate(1 1.5)"
        fill="#172015"
        stroke="#1b2316"
        strokeWidth="2"
        opacity=".26"
      />
      <path d={path} fill={"url(#" + id + ")"} opacity=".89" />
    </g>
  );
});
const perimeter = computed(() => hexRegionOutline(grid.cells).join(""));
const scene = computed(() => {
  const cells = grid.cells;
  const tiles = cells.map(({ x, y, key, col, row }) => {
    const t = terrainOf(key);
    return {
      x,
      y,
      cell: key,
      t,
      id: texture(t, key),
      bits: t === "path" ? roadMask(col, row, terrainOf) : 0,
    };
  });
  return {
    ground: tiles
      .filter((t) => t.t !== "water")
      .sort((a, b) => depth[a.t] - depth[b.t] || a.y - b.y || a.x - b.x),
    fill: tiles.filter((t) => t.t === "forest" || t.t === "water"),
    water: tiles.filter((t) => t.t === "water"),
    roads: tiles.filter((t) => t.t === "path"),
    coast: shoreline(cells, terrainOf),
    fringe: forestEdge(cells, terrainOf),
  };
});
export const Landscape = memo(function Landscape() {
  useSignals();
  const id = "terrain-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { ground, fill, water, roads, coast, fringe } = scene.value;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <polygon points={shape} />
        </clipPath>
        <clipPath id={id + "field"}>
          <path d={perimeter.value} clipRule="evenodd" />
        </clipPath>
        {water.length > 0 && (
          <clipPath id={id + "wet"}>
            <path d={coast.water} clipRule="evenodd" />
          </clipPath>
        )}
      </defs>
      <g clipPath={"url(#" + id + "field)"}>
        <path d={perimeter.value} fill="#807d44" fillRule="evenodd" />
        {fill.map((t) => (
          <Undercoat key={t.cell} {...t} />
        ))}
        {ground.map((t) => (
          <Ground key={t.cell} {...t} />
        ))}
        {fringe && <Fringe id={id + "forest"} path={fringe} />}
        {water.length > 0 && (
          <g data-shore={coast.edges} strokeLinecap="round" fill="none">
            <path
              d={coast.rim}
              stroke="#493b23"
              strokeOpacity=".38"
              strokeWidth="10"
            />
            <path
              d={coast.rim}
              stroke="#d7bb7f"
              strokeOpacity=".55"
              strokeWidth="6"
            />
            <g clipPath={"url(#" + id + "wet)"}>
              <path d={coast.water} fill="#294655" fillRule="evenodd" />
              {water.map((t) => (
                <Ground key={t.cell} {...t} />
              ))}
              <path
                d={coast.rim}
                stroke="#60aa99"
                strokeWidth="23"
                strokeOpacity=".19"
              />
              <path
                d={coast.rim}
                stroke="#85c9b0"
                strokeWidth="12"
                strokeOpacity=".32"
              />
              <path
                d={coast.rim}
                stroke="#cae1bd"
                strokeWidth="5"
                strokeOpacity=".49"
              />
            </g>
            <path
              d={coast.rim}
              stroke="#fff4cc"
              strokeWidth="1.3"
              strokeOpacity=".72"
            />
          </g>
        )}
        {roads.map((t) => (
          <Track key={t.cell} {...t} clip={"url(#" + id + ")"} />
        ))}
      </g>
    </g>
  );
});
export function Swatch({ terrain }: { terrain: Terrain }) {
  useSignals();
  const src = useAsset(
    terrain === "path" ? "road_material_01" : groups[terrain][0] + "_01",
    undefined,
    true,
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
