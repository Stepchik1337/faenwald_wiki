"use client";
import type { Labels } from "@/domain/provinces";
import { useEffect, useRef, useState } from "react";
import { Overlay, Inspector, type Region, type Catalog } from "./Provinces";
import styles from "./map.module.css";

const size = 4381;
type Point = { x: number; y: number };
const center = { x: size / 2, y: size / 2 };
type View = Point & { scale: number };
const initial = { ...center, scale: 0 };
function constrain(view: View | null, w: number, h: number) {
  const v = view ?? { ...center, scale: Math.max(w, h) / size };
  const scale = Math.max(Math.min(w, h) / size, Math.min(3, v.scale));
  const clamp = (n: number, d: number) => {
    const margin = Math.min(size / 2, d / (2 * scale));
    return Math.max(margin, Math.min(size - margin, n));
  };
  return { scale, x: clamp(v.x, w), y: clamp(v.y, h) };
}
function zoom(
  v: View,
  scale: number,
  w: number,
  h: number,
  anchor: Point = { x: 0, y: 0 },
) {
  const next = constrain({ ...v, scale }, w, h);
  const shift = 1 / v.scale - 1 / next.scale;
  return constrain(
    { scale: next.scale, x: v.x + anchor.x * shift, y: v.y + anchor.y * shift },
    w,
    h,
  );
}
export function Atlas({ labels }: { labels: Labels }) {
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const [{ w, h }, resize] = useState({ w: 1, h: 1 });
  const [view, set] = useState<View | null>(null);
  const [borders, toggle] = useState(true);
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const [catalog, load] = useState<Catalog>();
  const [selected, select] = useState<Region>();
  const [open, show] = useState(false);
  const tap = useRef<(Point & { id?: number }) | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/world-map/provinces-v2.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(load)
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [attempt]);
  function close() {
    select(undefined);
    show(false);
  }
  function go(r: Region) {
    select(r);
    set({ x: r.label[0], y: r.label[1], scale: Math.max(1, scale) });
  }
  const mode = "physical";
  useEffect(() => {
    const el = frame.current!;
    // A failed server-rendered image can finish before hydration.
    if (
      Array.from(el.querySelectorAll("img")).some(
        (i) => i.complete && !i.naturalWidth,
      )
    )
      fail(true);

    const observer = new ResizeObserver(() =>
      resize({ w: el.clientWidth, h: el.clientHeight }),
    );
    observer.observe(el);
    function wheel(e: WheelEvent) {
      if (e.ctrlKey) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const w = el.clientWidth,
        h = el.clientHeight;
      set((old) => {
        const v = constrain(old, w, h);
        return zoom(v, v.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), w, h, {
          x: e.clientX - box.left - w / 2,
          y: e.clientY - box.top - h / 2,
        });
      });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, []);
  const { scale, x, y } = constrain(view, w, h);
  const left = Math.round(w / 2 - x * scale),
    top = Math.round(h / 2 - y * scale),
    span = Math.round(size * scale);
  function pan(dx: number, dy: number, factor = 1, anchor?: Point) {
    set((old) => {
      const v = constrain(old, w, h);
      const z = zoom(v, v.scale * factor, w, h, anchor);
      return constrain(
        { ...z, x: z.x - dx / z.scale, y: z.y - dy / z.scale },
        w,
        h,
      );
    });
  }
  const tiles = [];
  if (span > 1096)
    for (let i = 0; i < size; i += 1024)
      for (let j = 0; j < size; j += 1024) {
        const a = Math.round(i * scale),
          b = Math.round(j * scale);
        const right = Math.round(Math.min(i + 1024, size) * scale),
          bottom = Math.round(Math.min(j + 1024, size) * scale);
        if (
          left + right <= 0 ||
          top + bottom <= 0 ||
          left + a >= w ||
          top + b >= h
        )
          continue;
        tiles.push(
          <img
            key={i + "-" + j}
            src={`/world-map/${mode}-${i}-${j}.png`}
            alt=""
            onError={() => fail(true)}
            style={{ left: a, top: b, width: right - a, height: bottom - b }}
          />,
        );
      }
  return (
    <section className={styles.atlas}>
      <div className={styles.tools}>
        <button
          disabled={!catalog}
          aria-expanded={open}
          onClick={() => (open ? close() : show(true))}
        >
          Области
        </button>
        <button
          aria-pressed={borders}
          onClick={() => {
            toggle(!borders);
            fail(false);
          }}
        >
          Границы
        </button>
        <div>
          <button
            aria-label="Уменьшить"
            disabled={span <= Math.min(w, h)}
            onClick={() => pan(0, 0, 1 / 1.5)}
          >
            −
          </button>
          <output>{Math.round(scale * 100)}%</output>
          <button
            aria-label="Увеличить"
            disabled={scale >= 3}
            onClick={() => pan(0, 0, 1.5)}
          >
            +
          </button>
          <button
            title="Исходный размер"
            onClick={() => set({ x, y, scale: 1 })}
          >
            1:1
          </button>
          <button onClick={() => set(initial)}>Целиком</button>
          <button onClick={() => set(null)}>Заполнить</button>
        </div>
      </div>
      <div
        ref={frame}
        tabIndex={0}
        role="region"
        aria-label="Карта Фенвальда"
        aria-describedby="atlas-help"
        className={styles.frame}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          const keys: Record<string, () => void> = {
            ArrowLeft: () => pan(80, 0),
            ArrowRight: () => pan(-80, 0),
            ArrowUp: () => pan(0, 80),
            ArrowDown: () => pan(0, -80),
            "+": () => pan(0, 0, 1.5),
            "=": () => pan(0, 0, 1.5),
            "-": () => pan(0, 0, 1 / 1.5),
            Escape: close,
            Home: () => set(initial),
          };
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            keys[e.key]();
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          tap.current = pointers.current.size
            ? null
            : {
                x: e.clientX,
                y: e.clientY,
                id: Number(
                  (e.target as Element)
                    .closest("[data-region]")
                    ?.getAttribute("data-region"),
                ),
              };
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerUp={(e) => {
          const start = tap.current;
          tap.current = null;
          if (
            !start ||
            Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5
          )
            return;
          const row = catalog?.rows.find((r) => r.id === start.id);
          select(row);
          show(Boolean(row));
        }}
        onLostPointerCapture={(e) => {
          tap.current = null;
          pointers.current.delete(e.pointerId);
        }}
        onPointerMove={(e) => {
          const points = pointers.current,
            prev = points.get(e.pointerId);
          if (!prev) return;
          if (
            tap.current &&
            Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 5
          )
            tap.current = null;
          const other = [...points].find(([id]) => id !== e.pointerId)?.[1];
          const x = e.clientX,
            y = e.clientY;
          points.set(e.pointerId, { x, y });
          if (!other) return pan(x - prev.x, y - prev.y);
          const box = e.currentTarget.getBoundingClientRect();
          const distance = Math.hypot(prev.x - other.x, prev.y - other.y);
          if (distance > 0)
            pan(
              (x - prev.x) / 2,
              (y - prev.y) / 2,
              Math.hypot(x - other.x, y - other.y) / distance,
              {
                x: (prev.x + other.x - w) / 2 - box.left,
                y: (prev.y + other.y - h) / 2 - box.top,
              },
            );
        }}
      >
        <div
          key={mode + attempt}
          style={{ position: "absolute", left, top, width: span, height: span }}
        >
          <img
            src={`/world-map/${mode}-overview.png`}
            alt={
              borders
                ? "Мир Фенвальда с границами"
                : "Физическая карта Фенвальда"
            }
            onError={() => fail(true)}
          />
          {tiles}
          {borders && (
            <img
              alt=""
              src="/world-map/province-mask.png"
              onError={() => fail(true)}
            />
          )}
          {catalog && <Overlay catalog={catalog} active={selected?.id} />}
        </div>
      </div>
      {open && catalog && (
        <Inspector
          labels={labels}
          catalog={catalog}
          selected={selected}
          go={go}
          close={close}
        />
      )}
      {failed && (
        <div role="alert">
          Карта загрузилась не полностью.{" "}
          <button
            onClick={() => {
              fail(false);
              retry(attempt + 1);
            }}
          >
            Повторить
          </button>
        </div>
      )}
      <p className={styles.hidden} id="atlas-help">
        Перетаскивайте карту или двигайте её стрелками. Для масштаба используйте
        два пальца, клавиши + и − или колесо.
      </p>
    </section>
  );
}
