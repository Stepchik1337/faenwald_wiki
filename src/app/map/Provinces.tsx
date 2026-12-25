"use client";
import { provinceKinds, type Labels } from "@/domain/provinces";
import { memo, useState } from "react";
import styles from "./map.module.css";

export type Region = {
  id: number;
  label: [number, number];
  area: number;
  count: number;
  water: string;
  land: string;
  filters: string[];
  neighbors: number[];
};
export type Catalog = { rows: Region[]; ids: Record<number, number> };
export const Overlay = memo(function Overlay({
  catalog,
  active,
}: {
  catalog: Catalog;
  active?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      className={styles.overlay}
      viewBox="0 0 4381 4381"
      fillRule="evenodd"
      fill="transparent"
    >
      {catalog.rows.map((r) => (
        <g key={r.id} data-region={r.id}>
          {r.water && <path d={r.water} />}
          {r.land && (
            <path
              d={r.land}
              fill={active === r.id ? "#bf304390" : "transparent"}
            />
          )}
        </g>
      ))}
    </svg>
  );
});
const filters = {
  provinces: "Провинции",
  groups: "Архипелаги",
  all: "Все области",
  water: "Вода",
  island: "Острова",
  strait: "Проливы",
  ambiguous: "Неоднозначные",
  single: "Один пиксель",
  small: "Малые области",
  multipart: "Несколько частей",
  land: "Суша",
};
export function Inspector({
  labels,
  catalog,
  selected,
  go,
  close,
}: {
  catalog: Catalog;
  selected?: Region;
  labels: Labels;
  go: (r: Region) => void;
  close: () => void;
}) {
  const entry = selected && labels[selected.id];
  const [filter, setFilter] = useState("provinces");
  const [error, setError] = useState(false);
  const list = catalog.rows.filter(
    (r) =>
      filter === "all" ||
      (filter === "groups"
        ? r.water && r.count
        : filter === "provinces" || filter === "land"
          ? r.count
          : r.filters.includes(filter)),
  );
  const at = list.findIndex((r) => r === selected);
  function step(delta: number) {
    const start = at < 0 && delta < 0 ? 0 : at;
    go(list[(start + delta + list.length) % list.length]);
    setError(false);
  }
  return (
    <div className={styles.inspector}>
      <div>
        <strong>
          {selected
            ? (entry?.name ??
              (selected.count ? "Провинция " : "Вода · ") + selected.id)
            : "Области карты"}
        </strong>
        <button aria-label="Закрыть" onClick={close}>
          ×
        </button>
      </div>
      {entry && selected && (
        <small>
          №{selected.id} · {provinceKinds[entry.kind]}{" "}
          {entry.href && <a href={entry.href}>Статья вики ↗</a>}
        </small>
      )}
      {selected && selected.count > 0 && (
        <small>
          {selected.count > 1
            ? (entry ? "Островов " : "Архипелаг · островов ") +
              selected.count +
              " · "
            : !entry && selected.water
              ? "Остров · "
              : ""}
          {selected.area.toLocaleString("ru")} пикс.²
        </small>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const id = Number(new FormData(e.currentTarget).get("id"));
          const row = catalog.rows.find(
            (r) => r.id === (catalog.ids[id] ?? id),
          );
          setError(!row);
          if (row) go(row);
        }}
      >
        <input
          key={selected?.id}
          name="id"
          aria-label="ID области"
          placeholder="ID области"
          inputMode="numeric"
          required
        />
        <button>Найти</button>
      </form>
      {error && <small>Область не найдена</small>}
      <select
        aria-label="Выборка"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        {Object.entries(filters).map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
      <div>
        <button
          disabled={!list.length}
          aria-label="Предыдущая область"
          onClick={() => step(-1)}
        >
          ←
        </button>
        <small>
          {at >= 0 ? at + 1 + " из " : "Всего "}
          {list.length}
        </small>
        <button
          disabled={!list.length}
          aria-label="Следующая область"
          onClick={() => step(1)}
        >
          →
        </button>
      </div>
      {selected && selected.neighbors.length > 0 && (
        <details>
          <summary>Соседние провинции</summary>
          {selected.neighbors.map((id) => (
            <button
              key={id}
              onClick={() => go(catalog.rows.find((r) => r.id === id)!)}
            >
              {labels[id]?.name ?? id}
            </button>
          ))}
        </details>
      )}
    </div>
  );
}
