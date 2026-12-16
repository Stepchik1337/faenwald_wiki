"use client";
import { Lab } from "./Lab";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ruleDesk } from "@/server/battle-rules";
import {
  groups,
  land,
  labels,
  defaults,
  validRules,
  modifier,
  abilities,
  faces,
  modes,
  ops,
  type BattleRuleset,
  type Param,
  type Land,
  type Ability,
} from "@/domain/battle-rules";
const sections = [
  "Обзор",
  "Параметры",
  "Отряды",
  "Модификаторы",
  "Местность",
  "Редакции",
  "Лаборатория",
];
const stats = {
  health: "Здоровье",
  attack: "Атака",
  morale: "Мораль",
  speed: "Скорость",
  cost: "Золото",
};
const terrainFields = {
  cost: "ОД",
  height: "Высота",
  pass: "Вход",
  arc: "Навес",
  direct: "Прямая",
  ranged: "Дальн. урон ×",
};
const keys = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
function diff(a: unknown, b: unknown, path = ""): string[] {
  if (a === b) return [];
  if (a && b && typeof a === "object" && typeof b === "object") {
    const old = a as Record<string, unknown>,
      next = b as Record<string, unknown>;
    return Array.from(
      new Set([...Object.keys(old), ...Object.keys(next)]),
    ).flatMap((k) =>
      diff(
        old[k],
        next[k],
        path +
          " / " +
          (labels[k as Param] ??
            land[k as Land] ??
            stats[k as keyof typeof stats] ??
            k),
      ),
    );
  }
  return [path + " · " + JSON.stringify(a) + " → " + JSON.stringify(b)];
}
function Differences({
  base,
  draft,
}: {
  base: BattleRuleset;
  draft: BattleRuleset;
}) {
  const sections: Record<string, string> = {
    params: "Параметры",
    terrain: "Местность",
    troops: "Отряды",
    mods: "Модификаторы",
    lineup: "Состав",
  };
  function keyed(r: BattleRuleset) {
    return { ...r, troops: Object.fromEntries(r.troops.map((t) => [t.id, t])) };
  }
  const a = keyed(base),
    b = keyed(draft);
  return (
    <>
      {(Object.keys(b) as (keyof typeof b)[]).map((k) => {
        const lines = diff(a[k], b[k]);
        return lines.length ? (
          <details key={k}>
            <summary>
              {sections[k] ?? k} · {lines.length}
            </summary>
            {lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </details>
        ) : null;
      })}
    </>
  );
}
export function Desk({ data }: { data: Awaited<ReturnType<typeof ruleDesk>> }) {
  const router = useRouter();
  const [r, set] = useState(data.draft),
    [tab, show] = useState(0),
    [q, query] = useState(""),
    [reason, explain] = useState(""),
    [msg, notify] = useState(""),
    [busy, lock] = useState(false),
    [filter, group] = useState(""),
    [base, choose] = useState("ЛКо");
  const [versions, compare] = useState<Record<string, BattleRuleset>>({});
  const source = data.current?.rules ?? defaults;
  const changes = diff(source, r);
  const valid = validRules(r),
    dirty = JSON.stringify(data.draft) !== JSON.stringify(r);
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  function edit(f: (copy: BattleRuleset) => void) {
    const copy = structuredClone(r);
    f(copy);
    set(copy);
    notify("");
  }
  async function save(publish = false, legacy = false) {
    if (!reason.trim() || !valid || busy) {
      notify("Проверьте значения и укажите причину");
      return;
    }
    if (
      publish &&
      !confirm(
        legacy
          ? "Вернуть прототип для новых сражений? Открытые комнаты сохранят свою редакцию."
          : "Опубликовать экспериментальные правила для новых сражений? Геометрия прямой наводки, прорыв и снабжение ещё требуют согласования. Открытые комнаты сохранят свою редакцию.",
      )
    )
      return;
    lock(true);
    try {
      const res = await fetch("/api/battle-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revision: data.revision,
          rules: r,
          reason,
          publish,
          legacy,
        }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error);
      router.refresh();
    } catch (e) {
      notify(String(e));
      lock(false);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") {
        e.preventDefault();
        void save();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function number(
    label: string,
    n: number,
    update: (v: number) => void,
    old?: number,
  ) {
    return (
      <input
        type="number"
        step="0.01"
        title={old === undefined ? label : "Было " + old}
        aria-label={label}
        data-changed={old !== undefined && n !== old}
        value={
          Number.isFinite(n) && !(n === -1 && label.includes("решен")) ? n : ""
        }
        placeholder="Решение"
        onChange={(e) => update(e.target.valueAsNumber)}
      />
    );
  }
  const list = r.troops.filter(
    (u) => (!filter || u.group === filter) && match(u.name + " " + u.id),
  );
  return (
    <section className="game-office constitution">
      <header>
        <span>Игровые механики · Ординарий</span>
        <h1>Боевая конституция</h1>
        <Link href="/battle/rules">Справочник игрока ↗</Link>
      </header>
      <nav>
        {sections.map((s, i) => (
          <button
            key={s}
            aria-pressed={tab === i}
            onClick={() => {
              show(i);
              query("");
            }}
          >
            {s}
          </button>
        ))}
      </nav>
      <fieldset disabled={busy}>
        {tab === 0 && (
          <>
            <div className="br-grid">
              {[
                [
                  "Опубликовано",
                  data.current ? "№ " + data.current.id : "Прототип",
                ],
                [
                  "Черновик",
                  data.history[0]?.published === 0
                    ? "№ " + data.revision
                    : "Нет",
                ],
                ["Отряды", r.troops.length],
                ["Модификаторы", r.mods.filter((m) => m.enabled).length],
              ].map(([k, v]) => (
                <div key={k}>
                  {k}
                  <h2>{v}</h2>
                </div>
              ))}
            </div>
            <h2>До публикации</h2>
            <p>
              Уточните базу морального урона и границу ослабления. Изменения
              действуют только в новых боях. Для возврата откройте «Редакции» и
              опубликуйте копию.
            </p>
            <p>
              Экспериментальная редакция. Прорыв, снабжение и стратегические
              последствия пока не исполняются автоматически. Шаблоны доступны
              для сравнения.
            </p>
          </>
        )}
        {[1, 2, 3, 4].includes(tab) && (
          <input
            type="search"
            placeholder="Поиск в разделе"
            aria-label="Поиск в разделе"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        )}
        {tab === 1 && (
          <>
            <h2>Инициатива · первыми ходят быстрые</h2>
            {r.priority.map((g, i) => (
              <button
                key={g}
                disabled={!i}
                onClick={() =>
                  edit((x) => {
                    x.priority.splice(i, 1);
                    x.priority.splice(i - 1, 0, g);
                  })
                }
              >
                {i + 1}. {groups[g]} ↑
              </button>
            ))}
            <button onClick={() => edit((x) => (x.blueFirst = !x.blueFirst))}>
              {r.blueFirst ? "Синие" : "Красные"} первыми
            </button>
            <label>
              Ослабление
              <select
                value={String(r.inclusive)}
                onChange={(e) =>
                  edit(
                    (x) =>
                      (x.inclusive =
                        e.target.value === "null"
                          ? null
                          : e.target.value === "true"),
                  )
                }
              >
                <option value="null">Не определено</option>
                <option value="true">На пороге и ниже</option>
                <option value="false">Строго ниже</option>
              </select>
            </label>
            <div className="br-grid">
              {keys(labels)
                .filter((k) => match(labels[k]))
                .map((k) => (
                  <label key={k}>
                    {labels[k]}
                    {number(
                      labels[k],
                      r.params[k],
                      (v) => edit((x) => (x.params[k] = v)),
                      source.params[k],
                    )}
                  </label>
                ))}
            </div>
          </>
        )}
        {tab === 2 && (
          <>
            <select
              aria-label="Категория"
              value={filter}
              onChange={(e) => group(e.target.value)}
            >
              <option value="">Все категории</option>
              {keys(groups).map((k) => (
                <option key={k} value={k}>
                  {groups[k]}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                const s = prompt(
                  "Новая стоимость для выбранных строк в золоте",
                );
                if (s?.trim() && Number.isFinite(+s))
                  edit((x) =>
                    x.troops.forEach((u) => {
                      if (list.some((v) => v.id === u.id) && u.cost !== null)
                        u.cost = +s;
                    }),
                  );
              }}
            >
              Изменить цены выборки
            </button>
            <div className="br-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Отряд · 100 человек</th>
                    {Object.values(stats).map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => {
                    const i = r.troops.indexOf(u);
                    return (
                      <tr key={u.id}>
                        <td>
                          <details>
                            <summary>{u.name}</summary>
                            <small>
                              {groups[u.group]} · {u.id}
                            </small>
                            {(
                              [
                                "name",
                                "requirement",
                                "state",
                                "reform",
                              ] as const
                            ).map((k, j) => (
                              <label key={k}>
                                {
                                  [
                                    "Название",
                                    "Условия найма",
                                    "Государство",
                                    "Реформа",
                                  ][j]
                                }
                                <input
                                  value={u[k]}
                                  onChange={(e) =>
                                    edit(
                                      (x) => (x.troops[i][k] = e.target.value),
                                    )
                                  }
                                />
                              </label>
                            ))}
                            {keys(abilities).map((a: Ability) => (
                              <label key={a}>
                                <input
                                  type="checkbox"
                                  checked={u.abilities.includes(a)}
                                  onChange={(e) =>
                                    edit(
                                      (x) =>
                                        (x.troops[i].abilities = e.target
                                          .checked
                                          ? [...u.abilities, a]
                                          : u.abilities.filter((v) => v !== a)),
                                    )
                                  }
                                />
                                {abilities[a]}
                              </label>
                            ))}
                          </details>
                        </td>
                        {keys(stats).map((k) => (
                          <td key={k}>
                            {u[k] === null
                              ? "Не нанимается"
                              : number(
                                  u.name + " · " + stats[k],
                                  u[k],
                                  (v) => edit((x) => (x.troops[i][k] = v)),
                                  source.troops[i]?.[k] ?? undefined,
                                )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <details>
              <summary>
                Состав сценариев · замена типов во всех стартовых позициях
              </summary>
              <div className="br-grid">
                {keys(r.lineup).map((k) => (
                  <label key={k}>
                    {k}
                    <select
                      value={r.lineup[k]}
                      onChange={(e) =>
                        edit((x) => (x.lineup[k] = e.target.value))
                      }
                    >
                      {r.troops.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
            <select
              aria-label="Основа шаблона"
              value={base}
              onChange={(e) => choose(e.target.value)}
            >
              {r.troops
                .filter((t) => !t.base)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
            <button
              onClick={() => {
                edit((x) => {
                  const t = x.troops.find((v) => v.id === base)!;
                  x.troops.push({
                    ...t,
                    id: crypto.randomUUID(),
                    base,
                    name: t.name + " · копия",
                  });
                });
                group("");
                query("");
              }}
            >
              ＋ Создать шаблон
            </button>
          </>
        )}
        {tab === 3 && (
          <>
            <p>
              Меньший приоритет срабатывает раньше. Условия в строке действуют
              совместно.
            </p>
            {r.mods.map(
              (m, i) =>
                match(m.name + " " + m.source) && (
                  <details key={i}>
                    <summary>
                      {m.enabled ? "●" : "○"} {m.name} · {ops[m.op]} {m.value} ·{" "}
                      {m.source}
                    </summary>
                    <div className="br-grid">
                      <label>
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) =>
                            edit((x) => (x.mods[i].enabled = e.target.checked))
                          }
                        />
                        Включено
                      </label>
                      {(["name", "source"] as const).map((k) => (
                        <label key={k}>
                          {k === "name" ? "Название" : "Источник"}
                          <input
                            value={m[k]}
                            onChange={(e) =>
                              edit((x) => (x.mods[i][k] = e.target.value))
                            }
                          />
                        </label>
                      ))}
                      {(["value", "priority"] as const).map((k) => (
                        <label key={k}>
                          {k === "value" ? "Значение" : "Приоритет"}
                          {number(k, m[k], (v) =>
                            edit((x) => (x.mods[i][k] = v)),
                          )}
                        </label>
                      ))}
                      {Object.entries({
                        from: groups,
                        to: groups,
                        unit: Object.fromEntries(
                          r.troops.map((t) => [t.id, t.name]),
                        ),
                        target: Object.fromEntries(
                          r.troops.map((t) => [t.id, t.name]),
                        ),
                        mode: modes,
                        ability: abilities,
                        face: faces,
                        terrain: land,
                        condition: {
                          always: "Всегда",
                          charge: "Разбег",
                          shot: "Выстрел",
                        },
                        op: ops,
                        stat: {
                          health: "Здоровье",
                          morale: "Мораль",
                          both: "Оба",
                        },
                      }).map(([k, opts], j) => (
                        <label key={k}>
                          {
                            [
                              "Атакующий",
                              "Защита",
                              "Тип атаки",
                              "Тип цели",
                              "Режим",
                              "Способность",
                              "Сторона",
                              "Клетка цели",
                              "Условие",
                              "Операция",
                              "Показатель",
                            ][j]
                          }
                          <select
                            value={String(m[k as keyof typeof m])}
                            onChange={(e) =>
                              edit((x) =>
                                Object.assign(x.mods[i], {
                                  [k]: e.target.value,
                                }),
                              )
                            }
                          >
                            {j < 8 && <option value="">Любое</option>}
                            {Object.entries(opts).map(([v, s]) => (
                              <option key={v} value={v}>
                                {String(s)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </details>
                ),
            )}
            <button
              onClick={() =>
                edit((x) => x.mods.push(modifier("Новый эффект", 1)))
              }
            >
              ＋ Модификатор
            </button>
          </>
        )}
        {tab === 4 && (
          <>
            <label>
              <input
                type="checkbox"
                checked={r.winter}
                onChange={(e) => edit((x) => (x.winter = e.target.checked))}
              />
              Зима · вода замерзает
            </label>
            <div className="br-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Местность</th>
                    {Object.values(terrainFields).map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {keys(land)
                    .filter((k) => match(land[k]))
                    .map((k) => (
                      <tr key={k}>
                        <td>{land[k]}</td>
                        {keys(terrainFields).map((f) => {
                          const v = r.terrain[k][f],
                            label = land[k] + " · " + terrainFields[f];
                          return (
                            <td key={f}>
                              {typeof v === "boolean" ? (
                                <input
                                  type="checkbox"
                                  checked={v}
                                  aria-label={label}
                                  onChange={(e) =>
                                    edit((x) =>
                                      Object.assign(x.terrain[k], {
                                        [f]: e.target.checked,
                                      }),
                                    )
                                  }
                                />
                              ) : (
                                number(label, v, (n) =>
                                  edit((x) =>
                                    Object.assign(x.terrain[k], { [f]: n }),
                                  ),
                                )
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tab === 6 &&
          (valid ? (
            <>
              <details>
                <summary>Сравнить редакции с черновиком</summary>
                <select
                  aria-label="Добавить редакцию"
                  value=""
                  onChange={async (e) => {
                    const id = e.currentTarget.value;
                    if (!id) return;
                    try {
                      const response = await fetch(
                        "/api/battle-rules?version=" + id,
                      );
                      if (!response.ok) throw Error();
                      const value = await response.json();
                      if (!validRules(value)) throw Error();
                      compare((prev) => ({ ...prev, [id]: value }));
                    } catch {
                      notify("Не удалось открыть редакцию");
                    }
                  }}
                >
                  <option value="">Добавить для сравнения</option>
                  {data.history
                    .filter((h) => !h.legacy && !versions[h.id])
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        №{h.id} · {h.reason}
                      </option>
                    ))}
                </select>
                {Object.entries(versions).map(([id, v]) => (
                  <section key={id}>
                    <h3>
                      № {id} → Черновик · {diff(v, r).length}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        compare((prev) =>
                          Object.fromEntries(
                            Object.entries(prev).filter(([k]) => k !== id),
                          ),
                        )
                      }
                    >
                      Убрать № {id}
                    </button>
                    <Differences base={v} draft={r} />
                  </section>
                ))}
              </details>
              <Lab
                rules={r}
                current={data.current?.rules}
                versions={versions}
              />
            </>
          ) : (
            <p>Исправьте параметры черновика.</p>
          ))}
        {(tab === 5 || tab === 0) && (
          <>
            <h2>История редакций</h2>
            {!data.history.length && <p>Пока нет сохранённых редакций.</p>}
            {data.history.slice(0, tab ? 60 : 4).map((h) => (
              <p key={h.id}>
                <button
                  title={h.checksum}
                  onClick={async () => {
                    if (dirty && !confirm("Заменить изменения?")) return;
                    const res = await fetch(
                      "/api/battle-rules?version=" + h.id,
                    );
                    if (res.ok) {
                      set(await res.json());
                      explain("На основе № " + h.id);
                      notify("Загружена копия для сравнения");
                    }
                  }}
                >
                  Открыть № {h.id}
                </button>{" "}
                {h.legacy
                  ? "Возврат к прототипу"
                  : h.published
                    ? "Публикация"
                    : "Черновик"}{" "}
                · {h.name} · {h.created_at.slice(0, 16).replace("T", " ")} UTC ·{" "}
                {h.reason}
              </p>
            ))}
          </>
        )}
        <details>
          <summary>
            Изменения относительно{" "}
            {data.current ? "№ " + data.current.id : "исходного ТЗ"} ·{" "}
            {changes.length}
          </summary>
          <Differences base={source} draft={r} />
        </details>
        <footer>
          <input
            placeholder="Причина изменения"
            aria-label="Причина изменения"
            value={reason}
            maxLength={300}
            onChange={(e) => explain(e.target.value)}
          />
          <button
            disabled={!dirty}
            onClick={() => {
              set(data.draft);
              notify("");
              explain("");
            }}
          >
            Отменить
          </button>
          <button disabled={!valid} onClick={() => save()}>
            Сохранить черновик
          </button>
          <button
            disabled={!valid || r.params.ratio < 0 || r.inclusive === null}
            onClick={() => save(true)}
          >
            Опубликовать
          </button>
          {data.current && (
            <button disabled={busy || dirty} onClick={() => save(true, true)}>
              Вернуть прототип для новых боёв
            </button>
          )}
          <span role="status">
            {!valid
              ? "Проверьте диапазон и точность значений"
              : msg || (dirty ? "Не сохранено" : "")}
          </span>
        </footer>
      </fieldset>
    </section>
  );
}
