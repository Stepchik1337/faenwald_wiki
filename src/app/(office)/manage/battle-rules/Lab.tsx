import { useState } from "react";
import {
  faces,
  modes,
  land,
  resolve,
  casualties,
  strength,
  type Contact,
  type BattleRuleset,
} from "@/domain/battle-rules";
export function Lab({
  rules,
  current,
}: {
  rules: BattleRuleset;
  current?: BattleRuleset;
}) {
  const [a, attack] = useState("ТКа"),
    [b, defend] = useState("СПо");
  const [c, change] = useState<Omit<Contact, "a" | "b">>({
    count: 100,
    linear: true,
    health: 120,
    mode: "melee",
    face: "front",
    run: 2,
    cover: 0,
    origin: "plain",
    target: "plain",
  });
  const [victim, set] = useState({ count: 100, health: 90, morale: 85 }),
    [rank, train] = useState(0);
  const [matrix, toggle] = useState(false);
  const roster = Object.fromEntries(rules.troops.map((t) => [t.id, t.name]));
  const choices = (
    label: string,
    obj: Record<string, string>,
    value: string,
    update: (s: string) => void,
  ) => (
    <label>
      {label}
      <select value={value} onChange={(e) => update(e.target.value)}>
        {Object.entries(obj).map(([v, s]) => (
          <option key={v} value={v}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
  const number = (
    label: string,
    value: number,
    update: (n: number) => void,
    max = 100,
  ) => (
    <label>
      {label}
      <input
        type="number"
        step={label.startsWith("Здоровье") || label === "Мораль цели" ? "any" : 1}
        min={0}
        max={max}
        value={value}
        onChange={(e) =>
          update(Math.max(0, Math.min(max, +e.target.value)))
        }
      />
    </label>
  );
  const get = (r: BattleRuleset, id: string) =>
    r.troops.find((v) => v.id === id)!;
  const valid = Number.isInteger(c.count) && c.count > 0 && Number.isInteger(victim.count) && victim.count > 0 && Number.isInteger(rank) && rank !== 1 && Number.isInteger(c.run) && Number.isInteger(c.cover);
  function result(r: BattleRuleset, label: string) {
    const src = get(r, a),
      dest = get(r, b);
    if (!src || !dest) return <p>Шаблон отсутствует в редакции</p>;
    const hit = resolve(r, { ...c, a: src, b: dest });
    const rest = Math.max(0, victim.health - hit.health);
    const losses = casualties(
      r,
      victim.count,
      1 - Math.min(1, rest / strength(dest, victim.count).health),
      true,
      rank,
    );
    return (
      <div>
        <small>{label}</small>
        <h2>
          {hit.health} здоровья · {hit.morale ?? "—"} морали
        </h2>
        <p>
          Остаток цели · {rest} /{" "}
          {hit.morale === null ? "—" : Math.max(0, victim.morale - hit.morale)}
        </p>
        <p>Отражение · {hit.reflected ?? "не определено"}</p>
        {hit.trace.map((s, i) => (
          <div key={i}>{s}</div>
        ))}
        <p>
          При успешном отходе · потери {+losses.total.toFixed(3)}, восстановлено{" "}
          {+losses.healed.toFixed(3)}. До округления людей.
        </p>
      </div>
    );
  }
  return (
    <>
      <h2>Лаборатория баланса</h2>
      <p>
        Сравнение одного удара. Доступность цели и геометрию проверяйте в
        тестовом бою. Выбранные условия можно моделировать отдельно.
      </p>
      <div className="br-grid">
        {choices("Атакующий", roster, a, (id) => {
          attack(id);
          change({
            ...c,
            health: get(rules, id).health * c.count / 100,
            run: get(rules, id).group === "horse" ? 2 : 0,
          });
        })}
        {number("Человек", c.count, (count) => change({
          ...c, count, health: c.count > 0 ? c.health * count / c.count : get(rules, a).health * count / 100
        }))}
        {number(
          "Здоровье атаки",
          c.health,
          (health) => change({ ...c, health }),
          100000,
        )}
        {choices("Цель", roster, b, (id) => {
          defend(id);
          const t = get(rules, id);
          set({ ...victim, health: t.health * victim.count / 100, morale: t.morale * victim.count / 100 });
        })}
        {number("Человек в цели", victim.count, (count) =>
          set({ ...victim, count,
            health: victim.count ? victim.health * count / victim.count : get(rules,b).health * count / 100,
            morale: victim.count ? victim.morale * count / victim.count : get(rules,b).morale * count / 100
          }),
        )}
        {number(
          "Здоровье цели",
          victim.health,
          (health) => set({ ...victim, health }),
          100000,
        )}
        {number(
          "Мораль цели",
          victim.morale,
          (morale) => set({ ...victim, morale }),
          100000,
        )}
        {number("Разбег · гексы", c.run, (run) => change({ ...c, run }))}
        {number(
          "Прикрыто флангов",
          c.cover,
          (cover) => change({ ...c, cover }),
          2,
        )}
        {number("Ранг медиков · 0 без них", rank, train)}
        {(["mode", "face", "origin", "target"] as const).map((k, i) => (
          <div key={k}>
            {choices(
              ["Атака", "Направление", "Позиция", "Рельеф цели"][i],
              [modes, faces, land, land][i],
              c[k],
              (v) => change({ ...c, [k]: v }),
            )}
          </div>
        ))}
      </div>
      {valid ? (
        <>
          <div className="br-grid">
            {result(rules, "Черновик")}
            {current && result(current, "Действующая редакция")}
          </div>
          <button onClick={() => toggle(!matrix)}>
            Матрица · физический урон на 10 000 золотых
          </button>
          {matrix && (
            <div className="br-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Отряд</th>
                    {rules.troops.map((t) => (
                      <th key={t.id} title={t.name}>
                        {t.id.slice(0, 5)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rules.troops.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}</td>
                      {rules.troops.map((v) => (
                        <td key={v.id}>
                          {u.cost
                            ? (
                                (resolve(rules, { ...c, a: u, b: v, health: Math.min(1, c.health / strength(get(rules,a), c.count).health) * strength(u,c.count).health }).health *
                                  10000) /
                                u.cost
                              ).toFixed(2)
                            : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <p>Минимум один человек. Медики только со II ранга.</p>
      )}
      <button
        disabled={rules.params.ratio < 0 || rules.inclusive === null}
        onClick={() => {
          sessionStorage.setItem("fw-draft", JSON.stringify(rules));
          window.open(
            "/battle-runtime/index.html?draft=1#/active-battle",
            "_blank",
          );
        }}
      >
        Тестовый бой с черновиком ↗
      </button>
      <p>
        Открывается отдельная локальная тренировка. Перед стартом задайте базу
        морали и границу ослабления в параметрах.
      </p>
    </>
  );
}
