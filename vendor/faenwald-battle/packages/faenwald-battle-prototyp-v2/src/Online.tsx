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
  const [scenario, setScenario] = useState(SCENARIOS[0].id);
  const [side, setSide] = useState<"blue" | "red">("blue");
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const r = snapshot.value;
  useEffect(() => {
    if (joined) return connect(network!, receiveBattle);
    if (network !== "new")
      request({ type: "sync", room: network! })
        .then((data) => {
          if (data.status === "closed") {
            receiveBattle(data);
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
          ? { type: "create", scenario, side }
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
        <h2>{selectedScenario.value.name}</h2>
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
        <ActiveBattlePage />
      </main>
    </div>
  );
}
