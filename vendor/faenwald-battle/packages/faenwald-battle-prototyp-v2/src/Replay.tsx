import { useEffect, useState } from "react";
import { badgesFor } from "./units/badges";
import { Portrait } from "./units/Counter";
import { Preview } from "./pages/hex-grid/Catalog";
import css from "./pages/hex-grid/catalog.module.css";
import type { timeline } from "./state/timeline";
export function Replay({
  data,
  close,
}: {
  data: ReturnType<typeof timeline>;
  close: () => void;
}) {
  const { frame, field, log, rounds, report } = data,
    end = log.length - 1;
  const [i, seek] = useState(end),
    [running, play] = useState(false),
    [speed, rate] = useState(1);
  useEffect(() => {
    if (!running) return;
    if (i === end) {
      play(false);
      return;
    }
    const timer = setTimeout(() => seek(i + 1), 1000 / speed);
    return () => clearTimeout(timer);
  }, [running, i, speed, end]);
  function go(n: number) {
    play(false);
    seek(n);
  }
  const lastCodes = new Map(frame(end).units.map((u) => [u.id, u.code]));
  const s = frame(i);
  const badges = badgesFor(
    s,
    undefined,
    s.opportunities[0]?.attackerId ?? s.order[s.turnIndex],
  );
  const result =
    report.reason ||
    (report.status === "closed"
      ? "Комната закрыта без игрового результата"
      : "Бой продолжается");
  const summary = report.armies.map((a) =>
    [
      a.side === "blue" ? "Синие" : "Красные",
      report.players?.[a.side],
      "в начале " + a.initial,
      "в строю " + a.remaining,
      "выбыли " + a.dead,
      "бегут " + a.flee,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  const heading = [
    report.catalog?.title ?? report.scenario,
    field.name,
    result,
    "Раунд " + report.round,
    report.rules ? "Устав №" + report.rules.id : "Прототип",
  ].join(" · ");
  function download(value: unknown, file: string) {
    const a = document.createElement("a");
    a.download = file;
    a.href = URL.createObjectURL(
      typeof value === "string"
        ? new Blob([value], { type: "text/plain;charset=utf-8" })
        : new Blob([JSON.stringify(value, null, 2)], {
            type: "application/json",
          }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <dialog
      className={css.book}
      aria-label="Хроника"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={close}
    >
      <header>
        <strong>Хроника · {field.name}</strong>
        <button onClick={close}>
          {data.recording ? "Вернуться" : "К тренировке"}
        </button>
      </header>
      <div className={css.bar}>
        <button onClick={() => go(0)}>В начало</button>
        <button disabled={!i} onClick={() => go(i - 1)}>
          Назад
        </button>
        <button
          disabled={!end}
          onClick={() => {
            if (i === end) seek(0);
            play(!running);
          }}
        >
          {running ? "Пауза" : "Воспроизвести"}
        </button>
        <button disabled={i === end} onClick={() => go(i + 1)}>
          Шаг
        </button>
        <button onClick={() => go(end)}>В конец</button>
        <select
          aria-label="Раунд"
          value={s.round}
          onChange={(e) => go(rounds.get(+e.target.value)!)}
        >
          {Array.from(rounds.keys()).map((n) => (
            <option key={n} value={n}>
              Раунд {n}
            </option>
          ))}
        </select>
        <select
          aria-label="Скорость"
          value={speed}
          onChange={(e) => rate(+e.target.value)}
        >
          {[0.5, 1, 2, 4].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
      <input
        aria-label="Шаг хроники"
        style={{ width: "100%" }}
        type="range"
        min={0}
        max={end}
        value={i}
        onChange={(e) => go(+e.target.value)}
      />
      <p>
        {i} / {end} · {log[i]}
      </p>
      <div className={css.columns}>
        <section>
          <strong>Команды</strong>
          {log.slice(Math.max(0, i - 8), i + 9).map((text, index) => {
            const n = Math.max(0, i - 8) + index;
            return (
              <button key={n} aria-pressed={i === n} onClick={() => go(n)}>
                {n} · {text}
              </button>
            );
          })}
        </section>
        <section>
          <Preview
            field={field}
            paths={data.paths.get(i)}
            horses={s.system?.horses}
            units={s.units
              .filter((u) => s.system?.flags[u.id]?.status !== "dead")
              .map((u) => ({ ...u, troop: u.title, info: badges.get(u.id) }))}
          />
          {(s.system?.log ?? []).map((line, k) => (
            <small key={k}>{line}</small>
          ))}
        </section>
        <section>
          <strong>{result}</strong>
          <small>
            {report.rules ? "Устав № " + report.rules.id : "Прототип"} · Раундов{" "}
            {report.round}
          </small>
          <small>{report.catalog?.title ?? report.scenario}</small>
          {summary.map((t) => (
            <small key={t}>{t}</small>
          ))}
          <button onClick={() => download(report, "battle-report.json")}>
            Скачать отчёт JSON
          </button>
          <button
            onClick={() =>
              download(
                [
                  heading,
                  ...summary,
                  ...report.formations.map(
                    (u) =>
                      u.id +
                      " · " +
                      u.title +
                      " · атак " +
                      u.attacks +
                      " · реакций " +
                      u.reactions +
                      " · перемещений " +
                      u.moves +
                      " · урон нанесён / получен " +
                      u.dealt +
                      " / " +
                      u.received +
                      " · здоровье " +
                      u.initial.health +
                      " → " +
                      u.final?.health +
                      " · мораль " +
                      u.initial.morale +
                      " → " +
                      u.final?.morale,
                  ),
                  ...log,
                ].join("\n"),
                "battle-report.txt",
              )
            }
          >
            Отчёт TXT
          </button>
          {data.recording && (
            <button
              onClick={() => download(data.recording, "battle-record.json")}
            >
              Скачать хронику
            </button>
          )}
          <strong>На последний шаг</strong>
          {report.formations.map((u) => (
            <div key={u.id}>
              <Portrait
                alt=""
                width={28}
                height={28}
                code={lastCodes.get(u.id) ?? ""}
                side={u.side}
              />
              {u.side === "blue" ? "Синие" : "Красные"} · {u.title}
              <small>
                {u.status === "dead"
                  ? "Уничтожен"
                  : u.status === "flee"
                    ? "Бежит"
                    : "В строю"}{" "}
                · Атаки {u.attacks} · Реакции {u.reactions} · Перемещения{" "}
                {u.moves} · Урон нанесён / получен {u.dealt} / {u.received} ·
                Здоровье {u.initial.health} → {u.final?.health ?? "—"} · Мораль{" "}
                {u.initial.morale} → {u.final?.morale ?? "—"}
              </small>
            </div>
          ))}
        </section>
      </div>
    </dialog>
  );
}
