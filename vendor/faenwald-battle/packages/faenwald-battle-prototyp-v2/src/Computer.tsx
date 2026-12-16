import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import {
  view,
  botTurn,
  startComputer,
  playComputer,
  newBattleId,
  rewind,
  saveTraining,
  movement,
  strike,
  marching,
} from "./state/battle-state";
import {
  current,
  levels,
  styles,
  type Computer,
  type Settings,
  type decide,
} from "./state/ai";
import { recruit, localArmy } from "./state/ai-muster";
import { initialBattle, type Action } from "./state/battle-engine";
import { configure } from "./state/campaign";
import { field, board, stagingMap } from "./state/grid-state";
import { SCENARIOS } from "./state/scenario-state";
import {
  budgets,
  fieldMuster,
  revise,
  fromCatalog,
  type Muster as Setup,
  type Side,
  type Draft,
} from "./state/muster";
import { Muster, choices } from "./Muster";
import { Preview } from "./pages/hex-grid/Catalog";
import { timeline } from "./state/timeline";
import { Replay } from "./Replay";
import css from "./computer.module.css";
export function Profile({
  value,
  set,
}: {
  value: Settings;
  set: (v: Settings) => void;
}) {
  return (
    <>
      <label>
        Сложность
        <select
          value={value.level}
          onChange={(e) => set({ ...value, level: +e.target.value })}
        >
          {levels.map((x, i) => (
            <option key={i} value={i}>
              {x}
            </option>
          ))}
        </select>
      </label>
      <label>
        Стиль командования
        <select
          value={value.style}
          onChange={(e) => set({ ...value, style: +e.target.value })}
        >
          {styles.map((x, i) => (
            <option key={i} value={i}>
              {x}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
export function ComputerSetup() {
  useSignals();
  const [maps] = useState(() =>
    [field.value, ...choices()].filter(
      (m, i, a) =>
        a.findIndex((v) => JSON.stringify(m) === JSON.stringify(v)) === i,
    ),
  );
  const [mapId, map] = useState(0),
    [mode, choose] = useState<Computer["mode"]>("training"),
    [gold, budget] = useState(budgets[0].gold);
  const [side, team] = useState<Side>("red"),
    [settings, set] = useState({ level: 1, style: 0, seed: 1 });
  const pin = view.value.origin;
  const [scenario, pick] = useState(pin ? "catalog" : "line-clash"),
    [legacy, old] = useState(false);
  const [draft, prepare] = useState<Setup>(),
    [error, tell] = useState("");
  useLayoutEffect(() => {
    stagingMap.value = draft?.field;
    return () => {
      stagingMap.value = undefined;
    };
  }, [draft?.field]);
  const fixed = mode === "training" && scenario === "catalog" && pin;
  const chosen = fixed ? maps[0] : maps[mapId];
  const available = view.value.system?.edition;
  const edition = legacy ? null : (available ?? null);
  const human = side === "red" ? "blue" : "red";
  function begin(d?: Draft) {
    try {
      const c: Computer = {
        ...settings,
        version: 2,
        mode,
        side,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
      };
      const id = newBattleId();
      if (mode === "muster") {
        if (!draft || !d) {
          const m = fieldMuster(gold, chosen, edition);
          const army = recruit(
            { gold, field: chosen, edition },
            side,
            settings,
          );
          revise(m, side, { army, revision: 0, ready: true });
          prepare(m);
          tell("");
          return;
        }
        const next = structuredClone(draft);
        revise(next, human, d);
        if (!d.ready) {
          prepare(next);
          tell("");
          return;
        }
        c.roster = {
          gold,
          red: next.teams.red.army,
          blue: next.teams.blue.army,
        };
        startComputer(localArmy(c.roster, chosen, edition, id), chosen, c);
      } else {
        const s = fixed
          ? fromCatalog(fixed, chosen, edition, id)
          : initialBattle(scenario, id);
        if (!fixed && edition) configure(s, edition, chosen);
        startComputer(s, chosen, c);
      }
      location.hash = "/active-battle";
    } catch (e) {
      tell(String(e));
    }
  }
  if (draft)
    return (
      <div className={css.draft}>
        <div>
          <button onClick={() => prepare(undefined)}>К настройкам</button>{" "}
          Войско компьютера уже собрано. {error}
        </div>
        <Muster
          room={{
            side: human,
            status: "deploying",
            mode: { gold, field: chosen },
            draft: { ...draft.teams[human], edition, opponentReady: true },
          }}
          local={begin}
        />
      </div>
    );
  return (
    <section className={css.setup}>
      <div>
        <h2>Против компьютера</h2>
        <label>
          Режим
          <select
            value={mode}
            onChange={(e) => choose(e.target.value as Computer["mode"])}
          >
            <option value="training">Тренировка против ИИ</option>
            <option value="muster">Сражение против ИИ</option>
          </select>
        </label>
        {mode === "training" ? (
          <label>
            Сценарий
            <select value={scenario} onChange={(e) => pick(e.target.value)}>
              {pin && <option value="catalog">{pin.name}</option>}
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Бюджет на сторону
            <select value={gold} onChange={(e) => budget(+e.target.value)}>
              {budgets.map((b) => (
                <option key={b.gold} value={b.gold}>
                  {b.name} · {b.gold.toLocaleString("ru-RU")}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Карта
          <select
            disabled={!!fixed}
            value={fixed ? 0 : mapId}
            onChange={(e) => map(+e.target.value)}
          >
            {maps.map((m, i) => (
              <option key={i} value={i}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ваша сторона
          <select value={side} onChange={(e) => team(e.target.value as Side)}>
            <option value="red">Синие</option>
            <option value="blue">Красные</option>
          </select>
        </label>
        <Profile value={settings} set={set} />
        {available && (
          <label>
            Правила
            <select value={+legacy} onChange={(e) => old(!!+e.target.value)}>
              <option value={0}>Устав № {available.id}</option>
              <option value={1}>Прототип</option>
            </select>
          </label>
        )}
        <p>
          {mode === "training"
            ? "Готовые армии, подсказки и повтор хода."
            : "Одинаковый бюджет. Компьютер выбирает войско до вашей расстановки."}{" "}
          {!edition &&
            "Прототип не определяет победителя автоматически. Итоги доступны в хронике."}
        </p>
        <button onClick={() => begin()}>
          {mode === "training" ? "Начать тренировку" : "Собрать войско"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
      <figure>
        <Preview
          field={chosen}
          units={
            fixed
              ? fixed.units
              : mode === "training"
                ? (SCENARIOS.find((x) => x.id === scenario)?.deployment.map(
                    ({ unit, col, row, facing }) => ({
                      side: unit.side,
                      troop: unit.code,
                      cell: col + "," + row,
                      facing,
                    }),
                  ) ?? [])
                : []
          }
        />
        <figcaption>
          {chosen.name} · {chosen.cells.length} гексов
        </figcaption>
      </figure>
    </section>
  );
}
export const names: Record<Action["type"], string> = {
  attack: "Атака",
  move: "Шаг",
  rotate: "Поворот",
  opportunity: "Оппортун",
  pass: "Пропуск",
  endTurn: "Завершить ход",
  accelerate: "Ускорение",
  breakthrough: "Прорыв",
  volley: "Залп",
  dismount: "Спешиться",
  remount: "В седло",
  agree: "Соглашение",
  surrender: "Сдача",
  retreat: "Отступление",
};
function label(a: Action) {
  return (
    names[a.type] +
    ("key" in a
      ? " → " + a.key
      : "targetId" in a
        ? " → " + a.targetId
        : "facing" in a
          ? " " + a.facing + "°"
          : "")
  );
}
export function ComputerTurn({ config }: { config: Computer }) {
  useSignals();
  const s = view.value,
    bot = botTurn.value,
    busy = !!strike.value || !!movement.value || marching.value;
  const [pause, stop] = useState(false),
    [delay, speed] = useState(650),
    [help, hint] = useState(false);
  const [data, review] = useState<ReturnType<typeof timeline>>(),
    [error, tell] = useState("");
  const [analysis, show] = useState<ReturnType<typeof decide>>(null);
  const chain = useRef(0),
    fail = useRef(0);
  const unit = current(s);
  const done = s.system?.result;
  useEffect(() => {
    show(null);
    if (!bot) chain.current = 0;
    if (busy || pause || done || data || (!bot && !help) || !unit) return;
    const worker = new Worker(new URL("./state/ai-worker.ts", import.meta.url));
    let active = true,
      timer = 0;
    function halt() {
      stop(true);
      tell("Расчёт остановлен. Нажмите «Продолжить» для повторной попытки.");
      worker.terminate();
    }
    let limit = window.setTimeout(halt, 10000);
    worker.onerror = halt;
    worker.onmessage = ({ data: d }: { data: ReturnType<typeof decide> }) => {
      clearTimeout(limit);
      if (!active) return;
      if (!d) return halt();
      if (help) show(d);
      if (!bot) return;
      timer = window.setTimeout(() => {
        if (!active) return;
        if (++chain.current > 500) return halt();
        if (!playComputer(d.command, s)) {
          if (++fail.current > 1) return halt();
          limit = window.setTimeout(halt, 10000);
          worker.postMessage({
            state: s,
            settings: {
              version: config.version,
              seed: config.seed,
              level: config.level,
              style: config.style,
            },
            side: config.side,
            cells: board.value,
          });
        } else fail.current = 0;
      }, delay);
    };
    worker.postMessage({
      state: s,
      settings: {
        version: config.version,
        seed: config.seed,
        level: config.level,
        style: config.style,
      },
      side: unit.side,
      cells: board.value,
    });
    return () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(limit);
      worker.terminate();
    };
  }, [s, bot, busy, pause, delay, done, help, data, config, unit]);
  return (
    <div className={css.strip}>
      <span role="status">
        {done ||
          "Раунд " +
            s.round +
            " · " +
            (bot ? (pause ? "ИИ на паузе" : "ИИ обдумывает ход") : "Ваш ход") +
            " · " +
            unit?.title}
      </span>
      {!done && (
        <>
          <button
            onClick={() => {
              fail.current = chain.current = 0;
              tell("");
              stop(!pause);
            }}
          >
            {pause ? "Продолжить" : "Пауза ИИ"}
          </button>
          <select
            aria-label="Скорость ИИ"
            value={delay}
            onChange={(e) => speed(+e.target.value)}
          >
            <option value={1200}>Медленно</option>
            <option value={650}>Обычно</option>
            <option value={30}>Быстро</option>
          </select>
        </>
      )}
      {config.mode === "training" && (
        <>
          <button aria-pressed={help} onClick={() => hint(!help)}>
            Подсказки
          </button>
          <button disabled={!s.revision || busy} onClick={() => rewind(false)}>
            Вернуть ход
          </button>
          <button disabled={busy} onClick={() => rewind(true)}>
            Сначала
          </button>
        </>
      )}
      <button
        disabled={busy}
        onClick={() => {
          try {
            review(timeline(saveTraining()));
          } catch (e) {
            tell(String(e));
          }
        }}
      >
        Итоги и хроника
      </button>
      {error}
      {help && analysis && (
        <details open>
          <summary>Совет · {label(analysis.command.action)}</summary>
          {analysis.variants.slice(0, 4).map(({ command, value, plan }, i) => (
            <p key={i}>
              {label(command.action)} · оценка {plan.toFixed(1)} · урон{" "}
              {value.damage.toFixed(1)} · мораль {value.morale.toFixed(1)} ·
              позиция {value.pos.toFixed(1)} · маршрут {value.route.toFixed(1)}{" "}
              · риск {value.risk}
            </p>
          ))}
        </details>
      )}
      {data && <Replay data={data} close={() => review(undefined)} />}
    </div>
  );
}
