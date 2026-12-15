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
  publicationIssues,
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
export function Desk({
  data: loaded,
}: {
  data: Awaited<ReturnType<typeof ruleDesk>>;
}) {
  const router = useRouter();
  const [data, updateDesk] = useState(loaded);
  const [conflict, compare] = useState(false);
  const [initial] = useState(() => {
    const rules = structuredClone(data.draft);
    if (rules.params.ratio < 0) rules.params.ratio = 60;
    rules.inclusive ??= true;
    return rules;
  });
  const [past, back] = useState<BattleRuleset[]>([]);
  const [future, forward] = useState<BattleRuleset[]>([]);
  const [attack, simulate] = useState(10);
  const [health, testHealth] = useState(50);
  const [r, replace] = useState(initial),
    [tab, show] = useState(0),
    [q, query] = useState(""),
    [reason, explain] = useState(""),
    [msg, notify] = useState(""),
    [busy, lock] = useState(false),
    [filter, group] = useState(""),
    [base, choose] = useState("ЛКо");
  const source = conflict ? data.draft : (data.current?.rules ?? defaults);
  const changes = diff(source, r);
  const issues = publicationIssues(r);
  const valid = validRules(r),
    dirty = JSON.stringify(initial) !== JSON.stringify(r);
  function set(next: BattleRuleset) {
    back([...past.slice(-39), r]);
    forward([]);
    replace(next);
  }
  const summary = "Мораль " + r.params.ratio + "% · плавная боеспособность";
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  function edit(f: (copy: BattleRuleset) => void) {
    const copy = structuredClone(r);
    f(copy);
    set(copy);
    notify("");
  }
  async function save(publish = false) {
    if (!valid || busy || (publish && issues.length)) {
      notify("Проверьте значения в редакции");
      return;
    }
    if (
      publish &&
      !confirm(
        summary +
          "\nПрименить редакцию ко всем текущим и новым боям? При наборе армий готовность сбросится. Недоступные отряды будут сняты с расстановки.",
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
          reason:
            reason.trim() ||
            (publish ? "Публикация · " : "Черновик · ") + summary,
          publish,
        }),
      });
      const result = await res.json();
      if (res.status === 409) {
        const latest = await fetch("/api/battle-rules?version=latest", {
          cache: "no-store",
        });
        if (latest.ok) {
          const snapshot = await latest.json();
          if (snapshot.revision > data.revision) {
            updateDesk(snapshot);
            compare(true);
            throw Error(
              "Сохранена другая редакция. Ваши правки остались в форме.",
            );
          }
        }
      }
      if (!res.ok) throw Error(result.error);
      notify(
        (publish ? "Опубликована редакция № " : "Сохранён черновик № ") +
          result.id,
      );
      window.scrollTo(0, 0);
      router.refresh();
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e));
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
          Number.isFinite(n) &&
          !(
            n === -1 &&
            (label.includes("решен") || label.startsWith("База морали"))
          )
            ? n
            : ""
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
      {data.history[0] && (
        <div className="br-receipt">
          {data.history[0].published
            ? "Опубликована редакция"
            : "Сохранён черновик"}{" "}
          №{data.revision} · {data.history[0].reason}
        </div>
      )}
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
            <p>
              Редакция применяется ко всем масштабам сражений, включая открытые
              комнаты и тренировки. Завершённые бои сохраняют результат.
            </p>
            <p>
              Экспериментальная редакция. Прорыв, снабжение и стратегические
              последствия пока не исполняются автоматически. Шаблоны доступны
              для сравнения.
            </p>
          </>
        )}
        {(tab === 0 || tab === 1) && (
          <>
            <h2>Мораль и боеспособность</h2>
            <p>В новых боях действует плавное снижение атаки по численности и здоровью.
              Порог и штраф ниже сохранены для совместимости старых боёв.</p>
            {(data.draft.params.ratio < 0 || data.draft.inclusive === null) && (
              <p>
                Для пустых полей предложены стартовые значения. Проверьте их
                перед публикацией.
              </p>
            )}
            <div className="br-grid">
              <label>
                База морали от атаки · %
                {number(
                  "База морали от атаки · %",
                  r.params.ratio,
                  (v) =>
                    edit((x) => (x.params.ratio = Number.isNaN(v) ? -1 : v)),
                  source.params.ratio,
                )}
              </label>
              <label>
                Историческое ослабление
                <select
                  aria-label="Ослабление"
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
                  {r.inclusive === null && (
                    <option value="null">Выберите условие</option>
                  )}
                  <option value="true">На пороге и ниже</option>
                  <option value="false">Строго ниже</option>
                </select>
              </label>
              <label>
                Порог здоровья · %
                {number(
                  "Порог здоровья",
                  r.params.threshold,
                  (v) => edit((x) => (x.params.threshold = v)),
                  source.params.threshold,
                )}
              </label>
            </div>
            <div className="br-sim">
              <div>
                <strong>Проверка на примере</strong>
                <p>Двигайте ползунки. Значения примера не сохраняются.</p>
              </div>
              <label>
                Атака · {attack}
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={attack}
                  onChange={(e) => simulate(+e.target.value)}
                />
              </label>
              <label>
                Здоровье · {health}%
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={health}
                  onChange={(e) => testHealth(+e.target.value)}
                />
              </label>
              <output aria-live="polite">
                {r.params.ratio >= 0
                  ? ((attack * health * r.params.ratio) / 10000).toLocaleString("ru-RU")
                  : "—"}{" "}
                урона по морали до поправок
                <br />
                {(attack * health / 100).toLocaleString("ru-RU")} атаки до поправок
              </output>
            </div>
            {tab === 0 && (
              <div className="br-shortcuts">
                <button onClick={() => show(2)}>Настроить отряды →</button>
                <button onClick={() => show(6)}>
                  Проверить бой в лаборатории →
                </button>
                <button onClick={() => show(5)}>
                  Вернуть прошлую редакцию →
                </button>
              </div>
            )}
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
            <div className="br-grid">
              {keys(labels)
                .filter(
                  (k) => k !== "ratio" && k !== "threshold" && match(labels[k]),
                )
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
            <Lab rules={r} current={data.current?.rules} />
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
                {h.published ? "Публикация" : "Черновик"} · {h.name} ·{" "}
                {h.created_at.slice(0, 16).replace("T", " ")} UTC · {h.reason}
              </p>
            ))}
          </>
        )}
        {conflict && (
          <div role="alert">
            <h2>Появилась редакция № {data.revision}</h2>
            <p>
              Проверьте отличия ниже. Повторное сохранение создаст новую
              редакцию со всеми значениями из формы.
            </p>
            <button
              onClick={() => {
                set(data.draft);
                compare(false);
                notify("");
              }}
            >
              Загрузить последнюю редакцию
            </button>
          </div>
        )}
        <details key={String(conflict)} open={conflict || undefined}>
          <summary>
            Изменения относительно{" "}
            {conflict
              ? "№ " + data.revision
              : data.current
                ? "№ " + data.current.id
                : "исходного ТЗ"}{" "}
            · {changes.length}
          </summary>
          {changes.map((c, i) => (
            <p key={i}>{c}</p>
          ))}
        </details>
        <div aria-live="polite">
          {issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
          {issues.length > 0 &&
            tab !== 0 &&
            tab !== 1 &&
            (r.params.ratio < 0 || r.inclusive === null) && (
              <button
                onClick={() => {
                  show(0);
                  query("");
                  window.scrollTo(0, 0);
                }}
              >
                К обязательным полям
              </button>
            )}
        </div>
        <footer>
          <div className="br-state">
            <strong>
              {busy
                ? "Сохраняем…"
                : !valid
                  ? "Проверьте поля"
                  : issues.length
                    ? "Публикация недоступна"
                    : "Готово к публикации"}
            </strong>
            <span>Изменений · {changes.length}</span>
            <button
              disabled={!past.length}
              onClick={() => {
                forward([r, ...future]);
                replace(past[past.length - 1]);
                back(past.slice(0, -1));
                notify("");
              }}
            >
              ↶ Назад
            </button>
            <button
              disabled={!future.length}
              onClick={() => {
                back([...past, r]);
                replace(future[0]);
                forward(future.slice(1));
                notify("");
              }}
            >
              ↷ Повторить
            </button>
          </div>
          <input
            placeholder="Комментарий к редакции (необязательно)"
            aria-label="Причина изменения"
            value={reason}
            maxLength={300}
            onChange={(e) => {
              explain(e.target.value);
              notify("");
            }}
          />
          <button
            disabled={!dirty}
            onClick={() => {
              set(initial);
              notify("");
              explain("");
            }}
          >
            Сбросить
          </button>
          <button disabled={!valid} onClick={() => save()}>
            Сохранить черновик
          </button>
          <button
            disabled={!valid || issues.length > 0}
            onClick={() => save(true)}
          >
            Опубликовать
          </button>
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
