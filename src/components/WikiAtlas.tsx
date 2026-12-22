"use client";
import { useState } from "react";
import Link from "next/link";
import { visibleAt, type AtlasPoint } from "@/domain/atlas";

export function WikiAtlas({
  points,
  focus,
}: {
  points: AtlasPoint[];
  focus?: string;
}) {
  const [year, setYear] = useState<number | null>(null);
  const [canon, setCanon] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const layers = Array.from(new Set(points.map((p) => p.layer)));
  const bounds = points
    .flatMap((p) => [p.from, p.to])
    .filter((n): n is number => n !== undefined)
    .sort((a, b) => a - b);
  const visible = points.filter(
    (p) =>
      !hidden.includes(p.layer) && (!canon || p.canon) && visibleAt(p, year),
  );
  const current = visible.find((p) => p.id === focus);
  return (
    <>
      <p className="muted">
        Условная сетка мира. Показаны точки из опубликованных статей. Координаты
        отсчитываются от верхнего левого угла.
      </p>
      <div className="atlas-layout">
        <div>
          <div className="atlas-grid" aria-label="Объекты на карте">
            {visible.map((p, i) => (
              <Link
                key={p.id}
                href={p.url}
                style={{ left: p.x + "%", top: p.y + "%" }}
                title={p.title}
                aria-label={p.title}
                aria-current={p === current ? "location" : undefined}
              >
                {i + 1}
              </Link>
            ))}
          </div>
          {bounds.length > 0 && (
            <label>
              Год · {year ?? "Все периоды"}
              <input
                type="range"
                min={bounds[0]}
                max={bounds.at(-1)}
                value={year ?? bounds[0]}
                onChange={(e) => setYear(e.target.valueAsNumber)}
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => {
              setYear(null);
              setHidden([]);
              setCanon(false);
            }}
          >
            Сбросить фильтры
          </button>
        </div>
        <aside>
          <h2>Слои</h2>
          {layers.map((layer) => (
            <label key={layer}>
              <input
                type="checkbox"
                checked={!hidden.includes(layer)}
                onChange={(e) =>
                  setHidden(
                    e.target.checked
                      ? hidden.filter((x) => x !== layer)
                      : [...hidden, layer],
                  )
                }
              />
              {layer}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={canon}
              onChange={(e) => setCanon(e.target.checked)}
            />
            Только канон
          </label>
          {current && (
            <Link href={current.url}>Вернуться к статье «{current.title}»</Link>
          )}
        </aside>
      </div>
      <h2 aria-live="polite">Объекты · {visible.length}</h2>
      {visible.map((p, i) => (
        <Link key={p.id} href={p.url} className="article-row">
          <strong>
            {i + 1}. {p.title}
          </strong>
          {p.layer} · {p.from ?? "…"} — {p.to ?? "…"}
        </Link>
      ))}
    </>
  );
}
