import { Rosters } from "./Rosters";
import { useState } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import { HexCanvas } from "./hex/HexCanvas";
import { HexGridLayer } from "./hex/HexGridLayer";
import { HEX_FILL_POINTS } from "./hex/hex-layout";
import { UNIT_AVATARS } from "./units/unit-avatars";
import type { AvatarCode } from "./state/avatar-code";
import { grid, validField, type Field } from "./state/grid-state";
import { abilities, groups, defaults, type Troop } from "./state/constitution";
import {
  budgets,
  price,
  compose,
  presets,
  zones,
  openTile,
  type Placement,
} from "./state/muster";
import { connected, pending, saveDraft, type Snapshot } from "./state/network";
import css from "./muster.module.css";

const money = (n: number) => n.toLocaleString("ru-RU");
const portrait = (t: Troop) => UNIT_AVATARS[(t.base || t.id) as AvatarCode];
export function choices(): Field[] {
  try {
    const saved = JSON.parse(
      localStorage.getItem("faenwald.fields.v1") ?? "[]",
    );
    if (Array.isArray(saved))
      return [
        ...presets,
        ...saved.filter((f: Field) => validField(f) && !f.extra?.length),
      ];
  } catch {}
  return presets;
}
export function roomTitle(gold: number) {
  return budgets.find((b) => b.gold === gold)?.name + " · " + money(gold);
}

export function Muster({
  room,
  local,
}: {
  room: Pick<Snapshot, "mode" | "draft" | "side" | "status">;
  local?: (draft: import("./state/muster").Draft) => void;
}) {
  useSignals();
  const [buy, choose] = useState(() =>
    Math.max(
      0,
      (room.draft?.edition?.rules ?? defaults).troops.findIndex(
        (t) => t.cost !== null && t.cost <= room.mode!.gold,
      ),
    ),
  );
  const [selected, select] = useState<number | null>(null);
  const [query, search] = useState(""),
    [category, filter] = useState(""),
    [compare, mark] = useState("");
  const [note, tell] = useState("");
  const d = room.draft!,
    m = { ...room.mode!, ...d },
    side = room.side;
  const rules = d.edition?.rules ?? defaults;
  const troops = rules.troops;
  const cost = price(m, side, d.army),
    left = m.gold - cost;
  const current = d.army.find((p) => p[1] === selected);
  const type = troops[current?.[0] ?? buy];
  const busy =
    !local && (pending.value || !connected.value || room.status === "closed");
  const locked = busy || d.ready;
  const zone = zones(m.field);
  const available = (i: number) => zone(side, i) && openTile(m.field, rules, i);
  function submit(army: Placement[], ready = false) {
    tell("");
    if (local) return local({ army, ready, revision: d.revision });
    if (!busy) void saveDraft({ army, ready, revision: d.revision });
  }
  function replace(index: number, angle: number) {
    if (current && !locked) {
      submit(d.army.map((p) => (p === current ? [p[0], index, angle] : p)));
      select(index);
    }
  }
  function place(i: number) {
    if (locked) return;
    tell("");
    if (!available(i))
      return tell(
        zone(side, i) ? "Местность непроходима" : "Гекс вне вашей зоны",
      );
    if (d.army.some((p) => p[1] === i)) {
      select(i);
      return;
    }
    if (current) return replace(i, current[2]);
    if (d.army.length >= 39) return tell("Достигнут предел в 39 отрядов");
    if (type.cost === null || type.cost > left) return tell(reason(type));
    submit([...d.army, [buy, i, side === "red" ? 180 : 0]]);
  }
  const slots = Math.min(39, grid.cells.filter((_, i) => available(i)).length);
  const free =
    grid.cells
      .map((c, i) => ({
        i,
        distance:
          Math.abs(c.col - 6) + Math.abs(c.row - (side === "blue" ? 12 : 2)),
      }))
      .filter(({ i }) => available(i) && !d.army.some((p) => p[1] === i))
      .sort((a, b) => a.distance - b.distance)[0]?.i ?? -1;

  const peer = troops.find((t) => t.id === compare);
  const reason = (t: Troop) =>
    t.cost === null
      ? "Нет цены"
      : free < 0
        ? "Зона заполнена"
        : t.cost > left
          ? "Не хватает " + money(t.cost - left)
          : "";
  function download() {
    const file = new Blob(
      [
        JSON.stringify({
          format: "fw-roster-1",
          troops: d.army.map(([i]) => troops[i].id),
        }),
      ],
      { type: "application/json" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "Состав.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function upload(file: File) {
    try {
      if (file.size > 16384) throw Error("Слишком большой файл");
      const army = compose(m, side, JSON.parse(await file.text()));
      submit(army);
      select(null);
    } catch (e) {
      tell(e instanceof SyntaxError ? "Неверный JSON" : (e as Error).message);
    }
  }
  return (
    <div className={css.desk}>
      <header>
        <strong>
          {m.field.name} · {roomTitle(m.gold)}
        </strong>
        <span>
          Отрядов {d.army.length} из {slots} · свободно {slots - d.army.length}
        </span>
        <b>Осталось {money(left)}</b>
        <button
          className={css.ready}
          disabled={busy || !d.army.length}
          onClick={() => submit(d.army, !d.ready)}
        >
          {d.ready ? "Снять готовность" : "Готов к бою"}
        </button>
      </header>
      <aside>
        <h3>Наём войска</h3>
        <div className={css.filters}>
          <input
            aria-label="Поиск отряда"
            placeholder="Поиск отряда"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Род войск"
            value={category}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">Все войска</option>
            {Object.entries(groups).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className={css.catalog}>
          {troops.map(
            (t, i) =>
              (!category || t.group === category) &&
              t.name.toLowerCase().includes(query.trim().toLowerCase()) && (
                <button
                  key={t.id}
                  disabled={locked || t.cost === null || t.cost > left}
                  aria-pressed={!current && buy === i}
                  onClick={() => {
                    choose(i);
                    select(null);
                    tell("");
                  }}
                >
                  <img alt="" src={portrait(t)} />
                  <span>
                    {t.name}
                    <small>{reason(t) || money(t.cost!) + " зол."}</small>
                  </span>
                </button>
              ),
          )}
        </div>
      </aside>
      <section className={css.map}>
        <HexCanvas
          overview
          world={grid.bounds}
          onCellClick={(key) =>
            place(grid.cells.findIndex((c) => c.key === key))
          }
        >
          <HexGridLayer>
            <g pointerEvents="none">
              {grid.cells.map(({ x, y, key }, i) => {
                if (!available(i)) return null;
                const p = d.army.find((v) => v[1] === i);
                return (
                  <g
                    key={key}
                    transform={`translate(${x} ${y})`}
                    data-zone={key}
                  >
                    <polygon
                      points={HEX_FILL_POINTS}
                      stroke={i === selected ? "#ffe09a" : "#a8c9ae"}
                      strokeWidth={i === selected ? 5 : 1.6}
                      fill={
                        p
                          ? side === "red"
                            ? "#832930"
                            : "#234777"
                          : "#508d7255"
                      }
                    />
                    {p && (
                      <g data-hired={key}>
                        <image
                          x={-23}
                          y={-23}
                          width={46}
                          height={46}
                          href={portrait(troops[p[0]])}
                        />
                        <path
                          transform={"rotate(" + p[2] + ")"}
                          d="M0 -39 L10 -25 L-10 -25Z"
                          fill="#ffe1a0"
                          stroke="#181714"
                        />
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          </HexGridLayer>
        </HexCanvas>
      </section>
      <aside className={css.detail}>
        <h3>{type.name}</h3>
        <span>
          Здоровье {type.health} · Атака {type.attack} · Мораль {type.morale} ·
          Инициатива {type.speed}
        </span>
        <small>{type.abilities.map((a) => abilities[a]).join(" · ")}</small>
        {type.requirement && <small>Справочно · {type.requirement}</small>}
        <details className={css.compare}>
          <summary>Сравнение и шаблоны</summary>
          <select
            aria-label="Сравнить с"
            value={compare}
            onChange={(e) => mark(e.target.value)}
          >
            <option value="">Сравнить с…</option>
            {troops.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {peer && (
            <table>
              <thead>
                <tr>
                  <th>Параметр</th>
                  <th>{type.name}</th>
                  <th>{peer.name}</th>
                </tr>
              </thead>
              <tbody>
                {(["health", "attack", "morale", "speed", "cost"] as const).map(
                  (k, i) => (
                    <tr key={k}>
                      <td>
                        {
                          ["Здоровье", "Атака", "Мораль", "Инициатива", "Цена"][
                            i
                          ]
                        }
                      </td>
                      <td>{type[k] ?? "—"}</td>
                      <td>{peer[k] ?? "—"}</td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          )}
          <button
            disabled={locked || !d.army.length}
            onClick={() => {
              if (confirm("Убрать все формирования с поля?")) {
                select(null);
                submit([]);
              }
            }}
          >
            Очистить состав
          </button>
          <button
            disabled={
              locked ||
              free < 0 ||
              type.cost === null ||
              type.cost > left ||
              d.army.length >= 39
            }
            onClick={() =>
              submit([
                ...d.army,
                [
                  current?.[0] ?? buy,
                  free,
                  current?.[2] ?? (side === "red" ? 180 : 0),
                ],
              ])
            }
          >
            {current ? "Дублировать" : "Нанять ещё"} ·{" "}
            {d.army.filter((p) => p[0] === (current?.[0] ?? buy)).length} в
            строю
          </button>
          <Rosters
            army={d.army.map(([i]) => troops[i].id)}
            apply={
              locked
                ? undefined
                : (r) => {
                    try {
                      submit(compose(m, side, r));
                    } catch (e) {
                      tell((e as Error).message);
                    }
                  }
            }
          />
          <button disabled={!d.army.length} onClick={download}>
            Скачать состав
          </button>
          <label>
            Загрузить в пустую зону
            <input
              type="file"
              accept=".json"
              disabled={locked || !!d.army.length}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </label>
        </details>
        <p role="status">
          {note ||
            (d.ready
              ? "Армия готова. Ждём соперника."
              : current
                ? "Выберите новый гекс или измените направление"
                : reason(type) ||
                  "Нажмите свободный гекс в выделенной зоне для найма")}
        </p>
        {!d.ready && (
          <div className={css.tools}>
            {current ? (
              <>
                <button
                  disabled={busy}
                  onClick={() => replace(current[1], (current[2] + 60) % 360)}
                >
                  ↻ {current[2]}°
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    submit(d.army.filter((p) => p !== current));
                    select(null);
                  }}
                >
                  Вернуть {money(type.cost!)}
                </button>
                <button onClick={() => select(null)}>К найму</button>
              </>
            ) : (
              <button
                disabled={
                  busy || free < 0 || type.cost === null || type.cost > left
                }
                onClick={() => place(free)}
              >
                Нанять на свободный гекс
              </button>
            )}
          </div>
        )}
        <div className={css.list}>
          {d.army.map(([t, i, angle]) => (
            <button
              key={i}
              aria-pressed={i === selected}
              onClick={() => {
                select(i);
                tell("");
              }}
            >
              {troops[t].name} · {money(troops[t].cost!)} зол. ·{" "}
              {grid.cells[i].key} · {angle}°
            </button>
          ))}
        </div>
        <small>
          Нанято на {money(cost)} ·{" "}
          {d.edition ? "Устав № " + d.edition.id : "Правила прототипа"}
        </small>
      </aside>
    </div>
  );
}
