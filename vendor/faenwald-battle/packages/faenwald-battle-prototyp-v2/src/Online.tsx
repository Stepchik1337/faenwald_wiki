import { Muster, choices, roomTitle } from "./Muster";
import { budgets, encodeField, zone, openTile } from "./state/muster";
import { defaults, type Edition } from "./state/constitution";
import { field } from "./state/grid-state";
import { ConstitutionLog } from "./ConstitutionLog";
import { useEffect, useState, useRef } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import {
  network,
  request,
  connect,
  snapshot,
  message,
  connected,
  allowed,
  pending,
} from "./state/network";
import { receiveBattle } from "./state/battle-state";
import { SCENARIOS, selectedScenario } from "./state/scenario-state";
import { ActiveBattlePage } from "./pages/active-battle/ActiveBattlePage";
import { RecentRooms } from "./RecentRooms";
import styles from "./app.module.css";

export function Online() {
  useSignals();

  const [code, setCode] = useState(network === "new" ? "" : network!);
  const [scenario, setScenario] = useState(
    new URLSearchParams(location.search).get("mode") === "muster"
      ? "muster"
      : SCENARIOS[0].id,
  );
  const [side, setSide] = useState<"blue" | "red">("blue");
  const [gold, budget] = useState(300000);
  const [joined, setJoined] = useState(false);
  const [maps] = useState(choices);
  const [published, setPublished] = useState<Edition | null>(null);
  useEffect(() => {
    if (network !== "new" || joined) return;
    let stopped = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/battle-rules", {
          cache: "no-store",
        });
        if (!response.ok) throw Error();
        const value: Edition | null = await response.json();
        if (!stopped) setPublished(value);
      } catch {
        if (!stopped) message.value = "Не удалось обновить правила комнаты";
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [joined]);
  const [map, pick] = useState(0);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const r = snapshot.value;
  useEffect(() => {
    if (joined) return connect(network!, receiveBattle);
    if (network !== "new")
      request({ type: "sync", room: network! })
        .then((data) => {
          if (data.status === "closed") {
            if (data.mode) field.value = data.mode.field;
            if (!data.draft) receiveBattle(data);
            snapshot.value = data;
          } else setJoined(true);
        })
        .catch(
          (e) =>
            (message.value = e.message.includes("Свободного")
              ? "Подтвердите участие, чтобы занять свободную сторону"
              : e.message),
        );
  }, [joined]);
  async function enter(create: boolean) {
    setBusy(true);
    try {
      const data = await request(
        create
          ? {
              type: "create",
              scenario,
              side,
              ...(scenario === "muster"
                ? { gold, map: encodeField(maps[map]) }
                : {}),
            }
          : {
              type: "join",
              room: code.trim().split("room=").pop()!.split(/[&#]/)[0],
            },
      );
      if (data.room !== network)
        window.parent.location.href = "/battle?room=" + data.room;
      else setJoined(true);
    } catch (e) {
      message.value = String(e);
      setBusy(false);
    }
  }
  const slots = (["blue", "red"] as const).map(
    (s) =>
      maps[map].cells.filter(
        (_, i) =>
          zone(s, i) && openTile(maps[map], published?.rules ?? defaults, i),
      ).length,
  );
  if (!r)
    return (
      <div className={styles.hall}>
        <section className={styles.lobby}>
          <h2>{network === "new" ? "Новая комната" : "Приглашение"}</h2>
          {joined ? (
            <p>{message.value || "Подключение…"}</p>
          ) : (
            <>
              {network === "new" && (
                <>
                  <select
                    aria-label="Режим"
                    value={scenario === "muster" ? "muster" : "classic"}
                    onChange={(e) =>
                      setScenario(
                        e.target.value === "muster"
                          ? "muster"
                          : SCENARIOS[0].id,
                      )
                    }
                  >
                    <option value="classic">Готовый сценарий</option>
                    <option value="muster">Сбор войска</option>
                  </select>
                  {scenario === "muster" ? (
                    <>
                      <select
                        aria-label="Бюджет на игрока"
                        value={gold}
                        onChange={(e) => budget(Number(e.target.value))}
                      >
                        {budgets.map((b) => (
                          <option key={b.gold} value={b.gold}>
                            {roomTitle(b.gold)}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Поле сражения"
                        value={map}
                        onChange={(e) => pick(Number(e.target.value))}
                      >
                        {maps.map((m, i) => (
                          <option key={i} value={i}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <p>
                        {published ? "Устав № " + published.id : "Прототип"} ·
                        Свободных мест (синие / красные) · {slots.join(" / ")}.
                        До начала боя состав скрыт. Можно выбрать свои
                        сохранённые поля 13×15.
                      </p>
                    </>
                  ) : (
                    <select
                      aria-label="Сценарий"
                      value={scenario}
                      onChange={(e) => setScenario(e.target.value)}
                    >
                      {SCENARIOS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label="Сторона"
                    value={side}
                    onChange={(e) =>
                      setSide(e.target.value === "red" ? "red" : "blue")
                    }
                  >
                    <option value="blue">Синие</option>
                    <option value="red">Красные</option>
                  </select>
                  <button disabled={busy} onClick={() => enter(true)}>
                    Создать комнату
                  </button>
                </>
              )}
              <h3>Войти по приглашению</h3>
              <input
                aria-label="Код комнаты"
                placeholder="Код или ссылка на комнату"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <button disabled={busy || !code} onClick={() => enter(false)}>
                Занять свободную сторону
              </button>
              <p role="status">{message.value}</p>
              <a href="/login" target="_blank" rel="noreferrer">
                Войти в аккаунт в новой вкладке
              </a>
            </>
          )}
        </section>
        {network === "new" && <RecentRooms />}
      </div>
    );
  const other = r.side === "blue" ? "red" : "blue";
  const enemy = r.players[other];
  const status = r.state.system?.result
    ? r.state.system.result
    : r.status === "closed"
      ? "Комната закрыта"
      : !connected.value
        ? "Соединение потеряно"
        : !enemy
          ? "Ожидание соперника"
          : r.draft
            ? r.draft.opponentReady
              ? "Соперник готов"
              : "Расстановка"
            : pending.value
              ? "Отправка…"
              : r.state.opportunities.length
                ? allowed.value
                  ? "Ваш оппортун"
                  : "Ожидание решения об оппортуне"
                : allowed.value
                  ? "Ваш ход"
                  : "Ход противника";
  return (
    <div className={styles.app}>
      <div className={styles.online}>
        <strong>{status}</strong>
        <span>
          {r.players[r.side]?.name} · {r.side === "blue" ? "Синие" : "Красные"}{" "}
          {enemy &&
            " / " + enemy.name + (enemy.online ? " ● в сети" : " ○ вне сети")}
        </span>
        <button onClick={() => dialog.current?.showModal()}>
          Комната {r.room.slice(0, 5)}
        </button>
        {message.value && <span role="status">{message.value}</span>}
      </div>
      <dialog id="room" className={styles.training} ref={dialog}>
        <h2>{r.mode ? roomTitle(r.mode.gold) : selectedScenario.value.name}</h2>
        <ConstitutionLog />
        <p>
          {connected.value ? "Сражение синхронизировано" : status} · №{" "}
          {r.state.revision}
        </p>
        <p>{r.room}</p>
        <p>
          {r.players[r.side]?.name} · {r.side === "blue" ? "Синие" : "Красные"}
        </p>
        <p>
          {enemy?.name}{" "}
          {enemy
            ? enemy.online
              ? "в сети"
              : "вне сети"
            : "Ожидание соперника"}
        </p>
        <button
          onClick={() =>
            navigator.clipboard
              .writeText(location.origin + "/battle?room=" + r.room)
              .then(() => (message.value = "Ссылка скопирована"))
              .catch(() => (message.value = "Скопируйте адрес страницы"))
          }
        >
          Копировать приглашение
        </button>
        {r.owner && r.status !== "closed" && (
          <button
            onClick={async () => {
              if (confirm("Закрыть комнату для обоих игроков?")) {
                try {
                  await request({ type: "close", room: r.room });
                  window.parent.location.href = "/battle?room=new";
                } catch {
                  dialog.current?.close();
                  message.value = "Не удалось подтвердить закрытие";
                }
              }
            }}
          >
            Закрыть комнату
          </button>
        )}
        <a href="/battle?room=new" target="_parent">
          Лобби сражений
        </a>
        <form method="dialog">
          <button>Вернуться</button>
        </form>
      </dialog>
      <main className={styles.main}>
        {r.draft ? (
          <Muster key={r.draft.edition?.id} room={r} />
        ) : (
          <ActiveBattlePage />
        )}
      </main>
    </div>
  );
}
