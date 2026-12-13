import { useState } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import { HexCanvas } from "./hex/HexCanvas";
import { HexGridLayer } from "./hex/HexGridLayer";
import { HEX_FILL_POINTS } from "./hex/hex-layout";
import { UNIT_AVATARS } from "./units/unit-avatars";
import type { AvatarCode } from "./state/avatar-code";
import { grid, validField, type Field } from "./state/grid-state";
import { abilities, defaults, type Troop } from "./state/constitution";
import {
  budgets,
  price,
  presets,
  zone,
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

export function Muster({ room }: { room: Snapshot }) {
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
  const busy = pending.value || !connected.value || room.status === "closed";
  const locked = busy || d.ready;
  const available = (i: number) => zone(side, i) && openTile(m.field, rules, i);
  function submit(army: Placement[], ready = false) {
    tell("");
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
    if (!available(i)) return tell("Выберите свободный гекс в своей зоне");
    if (d.army.some((p) => p[1] === i)) {
      select(i);
      return;
    }
    if (current) return replace(i, current[2]);
    if (type.cost === null || type.cost > left)
      return tell("Выберите доступный отряд");
    submit([...d.army, [buy, i, side === "red" ? 180 : 0]]);
  }
  const slots = grid.cells.filter((_, i) => available(i)).length;
  const free =
    grid.cells
      .map((c, i) => ({
        i,
        distance:
          Math.abs(c.col - 6) + Math.abs(c.row - (side === "blue" ? 12 : 2)),
      }))
      .filter(({ i }) => available(i) && !d.army.some((p) => p[1] === i))
      .sort((a, b) => a.distance - b.distance)[0]?.i ?? -1;
  return (
    <div className={css.desk}>
      <header>
        <strong>
          {m.field.name} · {roomTitle(m.gold)}
        </strong>
        <span>
          Отрядов {d.army.length} · свободно {slots - d.army.length}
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
        <div className={css.catalog}>
          {troops.map((t, i) => (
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
                <small>
                  {t.cost === null ? "Нет цены" : money(t.cost) + " зол."}
                </small>
              </span>
            </button>
          ))}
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
        <p role="status">
          {note ||
            (d.ready
              ? "Армия готова. Ждём соперника."
              : current
                ? "Выберите новый гекс или измените направление"
                : "Нажмите свободный гекс в выделенной зоне для найма")}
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
              {troops[t].name} · {grid.cells[i].key} · {angle}°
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
