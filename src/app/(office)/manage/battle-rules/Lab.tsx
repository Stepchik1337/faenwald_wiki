import {
  compareTrials,
  csv,
  readTrials,
  type Trial,
} from "@/domain/battle-trials";
import { useState, useRef, useEffect } from "react";
import {
  groups,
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
  versions,
}: {
  versions: Record<string, BattleRuleset>;
  rules: BattleRuleset;
  current?: BattleRuleset;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [automatic, open] = useState(false);
  useEffect(() => {
    function ready(e: MessageEvent) {
      const target = frame.current?.contentWindow;
      if (
        target &&
        e.source === target &&
        e.origin === location.origin &&
        e.data?.type === "fw-ai-ready"
      ) {
        target.postMessage(
          { type: "fw-lab", payload: { draft: rules, current } },
          location.origin,
        );
      }
    }
    window.addEventListener("message", ready);
    return () => window.removeEventListener("message", ready);
  }, [rules, current]);
  const [a, attack] = useState("ТКа"),
    [b, defend] = useState("СПо");
  const [c, change] = useState<Omit<Contact, "a" | "b">>({
    count: 100,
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
  const [list, queue] = useState<Trial[]>([]),
    [note, tell] = useState("");
  const [version, selectVersion] = useState(""),
    [group, selectGroup] = useState(""),
    [terrain, selectTerrain] = useState("");
  const batch = [
    ...compareTrials(list, rules, current),
    ...Object.entries(versions).flatMap(([id, v]) =>
      compareTrials(list, v).map((row) => ({ ...row, редакция: "№ " + id })),
    ),
  ];
  const peak = Math.max(
    1,
    ...batch.map((row) => (typeof row.урон === "number" ? row.урон : 0)),
  );
  const visible = batch.filter(
    (row) =>
      (!version || row.редакция === version) &&
      (!group ||
        rules.troops.find((t) => t.id === list[row.проба - 1].a)?.group ===
          group) &&
      (!terrain || list[row.проба - 1].c.target === terrain),
  );

  function download(ext: string) {
    const content =
      ext === "csv"
        ? csv(batch)
        : JSON.stringify({ format: "fw-lab-1", list, results: batch }, null, 2);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([content], {
        type: ext === "csv" ? "text/csv;charset=utf-8" : "application/json",
      }),
    );
    link.download = "faenwald-lab." + ext;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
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
        min={0}
        max={max}
        value={value}
        onChange={(e) =>
          update(Math.max(0, Math.min(max, Math.floor(+e.target.value))))
        }
      />
    </label>
  );
  const get = (r: BattleRuleset, id: string) =>
    r.troops.find((v) => v.id === id)!;
  const valid = c.count > 0 && victim.count > 0 && rank !== 1;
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
      <button type="button" onClick={() => open(!automatic)}>
        {automatic ? "Закрыть испытания" : "ИИ против ИИ"}
      </button>
      {automatic && (
        <iframe
          key={JSON.stringify([rules, current])}
          ref={frame}
          title="Автоматические сражения"
          style={{ width: "100%", height: "78vh", border: 0 }}
          src="/battle-runtime/index.html?aiLab=1"
        />
      )}
      <p>
        Сравнение одного удара. Доступность цели и геометрию проверяйте в
        тестовом бою. Выбранные условия можно моделировать отдельно.
      </p>
      <div className="br-grid">
        {choices("Атакующий", roster, a, (id) => {
          attack(id);
          change({
            ...c,
            health: get(rules, id).health,
            run: get(rules, id).group === "horse" ? 2 : 0,
          });
        })}
        {number("Человек", c.count, (count) => change({ ...c, count }))}
        {number(
          "Здоровье атаки",
          c.health,
          (health) => change({ ...c, health }),
          100000,
        )}
        {choices("Цель", roster, b, (id) => {
          defend(id);
          const t = get(rules, id);
          set({ ...victim, health: t.health, morale: t.morale });
        })}
        {number("Человек в цели", victim.count, (count) =>
          set({ ...victim, count }),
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
      <details>
        <summary>Серия испытаний · {list.length} из 24</summary>
        <p>
          Один контакт на пробу. Урон пересчитывается по условиям пробы и
          текущим редакциям без проверки достижимости. Для сохранения параметров
          скачайте JSON. Файл содержит результаты всех выбранных редакций.
          Фильтры меняют только вид таблицы.
        </p>
        <button
          type="button"
          disabled={!valid || list.length >= 24}
          onClick={() => queue([...list, { a, b, c, rank, victim }])}
        >
          Добавить пробу
        </button>
        <button
          type="button"
          disabled={!list.length}
          onClick={() => download("json")}
        >
          Скачать JSON
        </button>
        <button
          type="button"
          disabled={!list.length}
          onClick={() => download("csv")}
        >
          Скачать CSV
        </button>
        <label>
          Открыть серию
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 150000) throw Error();
                const loaded = readTrials(await file.text());
                if (!list.length || confirm("Заменить текущую серию?"))
                  queue(loaded);
                tell("");
              } catch {
                tell("Проверьте файл серии и число проб");
              }
            }}
          />
        </label>
        <p role="status">{note}</p>
        {!!list.length && (
          <>
            <div>
              {choices(
                "Редакция",
                {
                  "": "Все",
                  ...Object.fromEntries(
                    batch.map((r) => [r.редакция, r.редакция]),
                  ),
                },
                version,
                selectVersion,
              )}
              {choices(
                "Атакующий",
                { "": "Все", ...groups },
                group,
                selectGroup,
              )}
              {choices(
                "Местность цели",
                { "": "Любая", ...land },
                terrain,
                selectTerrain,
              )}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead>
                  <tr>
                    {[
                      "Проба",
                      "Редакция",
                      "Атака",
                      "Цель",
                      "Урон",
                      "Мораль",
                      "За 10 000 зол.",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.проба + row.редакция}>
                      <td>{row.проба}</td>
                      <td>{row.редакция}</td>
                      <td>{row.атака}</td>
                      <td>{row.цель}</td>
                      <td>
                        {row.урон}{" "}
                        {typeof row.урон === "number" && (
                          <meter
                            aria-label="Урон"
                            max={peak}
                            value={row.урон}
                          />
                        )}
                      </td>
                      <td>{row.мораль}</td>
                      <td>{row.за10000}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!visible.length && <p>Нет проб с такими условиями.</p>}
            </div>
          </>
        )}
        {list.map((t, i) => (
          <div key={i}>
            <strong>
              № {i + 1} · {roster[t.a] ?? t.a} → {roster[t.b] ?? t.b} ·{" "}
              {faces[t.c.face]} · {land[t.c.target]}
            </strong>

            <button
              type="button"
              disabled={!get(rules, t.a) || !get(rules, t.b)}
              onClick={() => {
                attack(t.a);
                defend(t.b);
                change(t.c);
                set(t.victim);
                train(t.rank);
              }}
            >
              Применить условия
            </button>
            <button
              type="button"
              onClick={() => queue(list.filter((_, k) => k !== i))}
            >
              Убрать пробу
            </button>
          </div>
        ))}
      </details>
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
                                (resolve(rules, { ...c, a: u, b: v }).health *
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
