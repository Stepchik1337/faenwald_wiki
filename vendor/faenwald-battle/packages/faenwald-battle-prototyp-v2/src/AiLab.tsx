import { pairStats } from "./state/ai-series";
import { useEffect, useRef, useState } from "react";
import { choices } from "./Muster";
import { Profile, names } from "./Computer";
import { weights, type Weights } from "./state/ai";
import type { Commander, Experiment, simulate } from "./state/ai-series";
import type { BattleRuleset } from "./state/constitution";
import { SCENARIOS } from "./state/scenario-state";
import css from "./computer.module.css";
const labels = {
  advance: "Наступление",
  safety: "Безопасность",
  damage: "Урон",
  morale: "Мораль",
  position: "Позиция",
  support: "Поддержка",
  depth: "Глубина поиска",
  width: "Ширина поиска",
};
const keys = Object.keys(labels) as (keyof Weights)[];
function defaults(): Commander {
  const settings = { level: 1, style: 0, seed: 1 };
  return { settings, weights: weights(settings), troops: ["СПо", "СПо"] };
}
type Editions = { draft: BattleRuleset; current?: BattleRuleset };
type Row = ReturnType<typeof simulate> & { edition: string };
function download(name: string, data: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Tune({
  value,
  set,
  rules,
  custom,
}: {
  value: Commander;
  set: (v: Commander) => void;
  rules: BattleRuleset;
  custom: boolean;
}) {
  const w = value.weights;
  return (
    <>
      <Profile
        value={value.settings}
        set={(settings) =>
          set({ ...value, settings, weights: weights(settings) })
        }
      />
      {custom && (
        <>
          <select
            aria-label="Добавить отряд"
            value=""
            onChange={(e) =>
              set({ ...value, troops: [...value.troops, e.target.value] })
            }
          >
            <option value="" disabled>
              Добавить отряд
            </option>
            {rules.troops
              .filter((t) => t.cost !== null)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
          {value.troops.map((t, i) => (
            <button
              key={i}
              onClick={() =>
                set({
                  ...value,
                  troops: value.troops.filter((_, j) => i !== j),
                })
              }
            >
              {t} ×
            </button>
          ))}
        </>
      )}
      <details>
        <summary>Веса и поиск</summary>
        <p>
          Больше вес — важнее фактор. Глубина и ширина увеличивают время
          расчёта.
        </p>
        {keys.map((k) => {
          const size = k === "depth" || k === "width";
          return (
            <label key={k}>
              {labels[k]} · {w[k]}
              <input
                type="range"
                min={size ? 1 : 0}
                max={size ? 4 : 3}
                step={size ? 1 : 0.1}
                value={w[k]}
                onChange={(e) =>
                  set({ ...value, weights: { ...w, [k]: +e.target.value } })
                }
              />
            </label>
          );
        })}
        <button
          onClick={() => set({ ...value, weights: weights(value.settings) })}
        >
          Сбросить веса
        </button>
        <button onClick={() => download("weights.json", JSON.stringify(w))}>
          Выгрузить веса
        </button>
        <input
          aria-label="Загрузить веса"
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              if (f.size > 2048) throw Error();
              const a = JSON.parse(await f.text());
              if (
                !keys.every(
                  (k) =>
                    Number.isFinite(a[k]) &&
                    (k === "depth" || k === "width"
                      ? Number.isInteger(a[k]) && a[k] >= 1 && a[k] <= 4
                      : a[k] >= 0 && a[k] <= 3),
                )
              )
                throw Error();
              set({
                ...value,
                weights: Object.fromEntries(
                  keys.map((k) => [k, a[k]]),
                ) as Weights,
              });
            } catch {
              alert("Проверьте файл весов");
            }
          }}
        />
      </details>
    </>
  );
}
export function AiLab() {
  const [rules, accept] = useState<Editions>(),
    [maps] = useState(choices);
  const [x, set] = useState<Experiment>({
    blue: defaults(),
    red: defaults(),
    scenario: "melee-lock",
    field: maps[0],
    rounds: 10,
    seed: 1,
    swap: false,
  });
  const [n, count] = useState(1),
    [kind, choose] = useState("Черновик"),
    [rows, save] = useState<Row[]>([]);
  const [busy, run] = useState(false),
    [error, tell] = useState("");
  const worker = useRef<Worker | null>(null),
    input = useRef<unknown>(null);
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.source === parent &&
        parent !== window &&
        e.origin === location.origin &&
        e.data?.type === "fw-lab"
      )
        accept(e.data.payload);
    }
    window.addEventListener("message", receive);
    if (parent !== window)
      parent.postMessage({ type: "fw-ai-ready" }, location.origin);
    return () => {
      window.removeEventListener("message", receive);
      worker.current?.terminate();
    };
  }, []);
  if (!rules) return <p>Ожидание параметров Ординария…</p>;
  const available: Record<string, BattleRuleset | null> = {
    Черновик: rules.draft,
    Прототип: null,
  };
  if (rules.current) available["Действующая"] = rules.current;
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    run(false);
  }
  function start() {
    const series = kind === "Сравнить" ? ["Черновик", "Действующая"] : [kind];
    input.current = {
      format: "fw-ai-series-1",
      algorithm: 2,
      x,
      n,
      series,
      available,
    };
    const w = new Worker(new URL("./state/ai-worker.ts", import.meta.url));
    worker.current = w;
    run(true);
    save([]);
    tell("");
    let i = 0;
    function next() {
      const edition = series[i % series.length];
      w.postMessage({
        trial: x,
        rules: available[edition],
        index: Math.floor(i / series.length),
        edition,
      });
    }
    w.onmessage = ({ data }) => {
      if (w !== worker.current) return;
      if (data.error) {
        tell(data.error);
        cancel();
        return;
      }
      save((old) => [...old, data]);
      i++;
      if (i === n * series.length) cancel();
      else next();
    };
    w.onerror = () => {
      tell("Расчёт прерван");
      cancel();
    };
    next();
  }
  return (
    <div className={css.lab}>
      <h2>Автоматические сражения</h2>
      <p>
        Выборка игр компьютера. Результаты не предсказывают эффективность войск
        у людей. В прототипе нет автоматического исхода.
      </p>
      <fieldset disabled={busy}>
        <label>
          Редакция
          <select value={kind} onChange={(e) => choose(e.target.value)}>
            {[
              ...Object.keys(available),
              ...(rules.current ? ["Сравнить"] : []),
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Поле
          <select onChange={(e) => set({ ...x, field: maps[+e.target.value] })}>
            {maps.map((m, i) => (
              <option value={i} key={i}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Сценарий
          <select
            value={x.scenario}
            onChange={(e) => set({ ...x, scenario: e.target.value })}
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value="muster">Свои составы · до 600 000</option>
          </select>
        </label>
        <label>
          Партий на редакцию
          <select
            value={n}
            onChange={(e) => {
              count(+e.target.value);
              if (+e.target.value === 1) set({ ...x, swap: false });
            }}
          >
            {[1, 10, 25, 50, 100].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Раундов
          <input
            type="number"
            min={1}
            max={60}
            value={x.rounds}
            onChange={(e) =>
              set({
                ...x,
                rounds: Math.min(60, Math.max(1, Math.floor(+e.target.value))),
              })
            }
          />
        </label>
        <label>
          Начальное число
          <input
            type="number"
            value={x.seed}
            onChange={(e) => set({ ...x, seed: +e.target.value >>> 0 })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            disabled={n === 1}
            checked={x.swap && n > 1}
            onChange={() => set({ ...x, swap: !x.swap })}
          />{" "}
          Парные игры · одно начальное число, обмен командирами и своими
          составами
        </label>
        {(["blue", "red"] as const).map((s) => (
          <section key={s}>
            <h3>{s === "blue" ? "Синие" : "Красные"}</h3>
            <Tune
              value={x[s]}
              set={(v) => set({ ...x, [s]: v })}
              rules={available[kind] ?? rules.draft}
              custom={x.scenario === "muster"}
            />
          </section>
        ))}
      </fieldset>
      <button onClick={busy ? cancel : start}>
        {busy ? "Остановить" : "Запустить серию"}
      </button>{" "}
      Выполнено {rows.length}{" "}
      <progress value={rows.length} max={n * (kind === "Сравнить" ? 2 : 1)} />
      {error}
      {rows.length > 0 && (
        <>
          <button
            onClick={() =>
              download(
                "ai.json",
                JSON.stringify({ input: input.current, rows }),
              )
            }
          >
            JSON
          </button>
          <button
            onClick={() =>
              download(
                "ai.csv",
                "Редакция,Число,Командир синих,Раунд,Команд,Итог,Урон синих,Урон красных,мс\n" +
                  rows
                    .map((r) =>
                      [
                        r.edition,
                        r.seed,
                        r.flipped ? "Б" : "А",
                        r.round,
                        r.steps,
                        r.result || r.stop,
                        r.blue.damage,
                        r.red.damage,
                        r.ms,
                      ].join(","),
                    )
                    .join("\n"),
              )
            }
          >
            CSV
          </button>
          {[...new Set(rows.map((r) => r.edition))].map((k) => {
            const a = rows.filter((r) => r.edition === k),
              wins = a.filter((r) => r.result === "Победа синих").length,
              red = a.filter((r) => r.result === "Победа красных").length,
              stops = a.filter((r) => r.stop).length;
            const pairs = pairStats(a);
            return (
              <p key={k}>
                {k} · выборка {a.length} · завершено {a.length - stops} ·
                остановлено {stops} · победы синих {wins}{" "}
                <meter value={wins} max={a.length} /> красных {red}{" "}
                <meter value={red} max={a.length} /> · в среднем{" "}
                {(a.reduce((n, r) => n + r.round, 0) / a.length).toFixed(1)}{" "}
                раундов,{" "}
                {Math.round(a.reduce((n, r) => n + r.ms, 0) / a.length)} мс
                {a.some((r) => r.flipped) && (
                  <>
                    <br />
                    Завершённых пар · {pairs.complete}. Обе партии выиграли
                    синие · {pairs.blue}, красные · {pairs.red}. Обе партии
                    выиграл командир А · {pairs.first}, Б · {pairs.second}. А
                    начинает за синих, Б за красных.
                  </>
                )}
              </p>
            );
          })}
          <table>
            <thead>
              <tr>
                <th>Серия</th>
                <th>Результат</th>
                <th>Синие</th>
                <th>Красные</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    {r.edition} · {r.seed} · {r.round} р. · за синих{" "}
                    {r.flipped ? "Б" : "А"}
                  </td>
                  <td>
                    {r.result || "Остановлено · " + r.stop}
                    <details>
                      <summary>Действия</summary>
                      {Object.entries(r.actions)
                        .map(
                          ([k, v]) =>
                            names[k as keyof typeof names] + " × " + v,
                        )
                        .join(", ")}
                    </details>
                  </td>
                  {[r.blue, r.red].map((t, j) => (
                    <td key={j}>
                      <details>
                        <summary>
                          В строю {t.active.length}, выбыло {t.out.length}
                        </summary>
                        {t.initial.join(", ")}
                      </details>
                      Урон {t.damage.toFixed(1)} / получено{" "}
                      {t.received.toFixed(1)} · мораль {t.morale.toFixed(1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
