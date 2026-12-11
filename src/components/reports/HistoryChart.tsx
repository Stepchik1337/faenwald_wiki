"use client";
import { useState } from "react";
import Link from "next/link";
import { number } from "@/components/economy/Fields";
import type { HistoryEntry } from "@/server/game-reports";

const metrics = {
  treasury: ["Казна", "ден. ед.", 1],
  population: ["Население", "чел.", 1],
  taxes: ["Налоговые поступления", "ден. ед.", 1],
  expenses: ["Расходы", "ден. ед.", 1],
  productivity: ["Производительность домена", "%", 100],
  exploitation: ["Эксплуатация домена", "%", 100],
  technology: ["Технологическое развитие домена", "T", 1],
} as const;

export function HistoryChart({
  series,
  base,
}: {
  series: HistoryEntry[];
  base: string;
}) {
  const [metric, setMetric] = useState<keyof typeof metrics>("treasury");
  const [limit, setLimit] = useState(10);
  const [selected, setSelected] = useState<string>();
  if (!series.length) return null;
  const [label, unit, factor] = metrics[metric];
  const window = series.slice(0, limit).reverse();
  const values = window.map((entry) => entry[metric] * factor);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const points = window.map((entry, index) => ({
    entry,
    value: values[index],
    x: window.length === 1 ? 200 : 20 + (360 * index) / (window.length - 1),
    y: high === low ? 60 : 100 - (80 * (values[index] - low)) / (high - low),
  }));
  const detail =
    points.find((point) => point.entry.id === selected) ?? points.at(-1)!;
  return (
    <section className="report-folio">
      <h2>Динамика развития</h2>
      <div className="game-actions">
        <label>
          Показатель{" "}
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as keyof typeof metrics)}
          >
            {Object.entries(metrics).map(([id, [title]]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          Период{" "}
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            <option value="5">Последние 5</option>
            <option value="10">Последние 10</option>
            <option value="50">Последние 50</option>
          </select>
        </label>
      </div>
      <div className="report-chart-caption">
        <span>
          {label} · {unit}
        </span>
        <span>
          {number(low)} — {number(high)}
        </span>
      </div>
      <svg
        viewBox="0 0 400 120"
        className="report-chart"
        aria-label={label}
        role="group"
      >
        <path
          d="M20 20 H380 M20 60 H380 M20 100 H380"
          className="report-chart-grid"
        />
        {points.length > 1 && (
          <polyline
            points={points.map((p) => `${p.x},${p.y}`).join(" ")}
            className="report-chart-line"
          />
        )}
        {points.map(({ entry, x, y, value }) => (
          <a
            href={base + "/" + entry.turn_id}
            key={entry.id}
            aria-label={`Ход ${entry.number} · ${number(value)} ${unit}`}
            onFocus={() => setSelected(entry.id)}
            onPointerEnter={() => setSelected(entry.id)}
          >
            <title>
              Ход {entry.number} · {number(value)} {unit}
            </title>
            <circle cx={x} cy={y} r={detail.entry.id === entry.id ? 5 : 3} />
            <circle cx={x} cy={y} r="11" fill="transparent" />
          </a>
        ))}
      </svg>
      <Link href={base + "/" + detail.entry.turn_id}>
        Ход {detail.entry.number} · {number(detail.value)} {unit}
      </Link>
    </section>
  );
}
