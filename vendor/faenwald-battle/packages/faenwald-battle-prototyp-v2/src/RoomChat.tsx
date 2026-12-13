import { useEffect, useRef, useState } from "react";
import { request } from "./state/network";
import styles from "./app.module.css";
type Message = {
  id: string;
  side: string;
  name: string;
  text: string;
  at: number;
};
export function RoomChat({ room, closed }: { room: string; closed: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null);
  const [messages, show] = useState<Message[]>([]),
    [text, write] = useState(""),
    [error, tell] = useState(""),
    [busy, lock] = useState(false),
    [unread, flag] = useState(false);
  const seq = useRef(0);
  async function load() {
    const n = ++seq.current;
    try {
      const data = await request({ type: "messages", room });
      if (n === seq.current) {
        show(data.messages);
        tell("");
        flag(false);
      }
    } catch (e) {
      if (n === seq.current) tell((e as Error).message);
    }
  }
  useEffect(() => {
    const refresh = () => {
      if (dialog.current?.open) void load();
      else flag(true);
    };
    const resume = () => {
      if (dialog.current?.open) void load();
    };
    window.addEventListener("battle-chat", refresh);
    window.addEventListener("online", resume);
    return () => {
      window.removeEventListener("battle-chat", refresh);
      window.removeEventListener("online", resume);
    };
  }, [room]);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);
  return (
    <>
      <button
        onClick={() => {
          dialog.current?.showModal();
          void load();
        }}
      >
        Чат{unread ? " •" : ""}
      </button>
      <dialog
        aria-label="Чат участников"
        ref={dialog}
        className={styles.training}
      >
        <h2>Чат участников</h2>
        <small>Последние 60 сообщений · Видят обе стороны</small>
        <div
          role="log"
          ref={list}
          style={{
            display: "block",
            maxHeight: "44dvh",
            overflowY: "auto",
            overflowWrap: "anywhere",
          }}
        >
          {messages.map((m) => (
            <p key={m.id}>
              <strong
                style={{ color: m.side === "blue" ? "#99c6ff" : "#ffa396" }}
              >
                {m.name}
              </strong>{" "}
              ·{" "}
              {new Date(m.at).toLocaleString("ru-RU", {
                dateStyle: "short",
                timeStyle: "short",
              })}
              <br />
              {m.text}
            </p>
          ))}
        </div>
        {!closed && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!text.trim() || busy) return;
              lock(true);
              try {
                await request({ type: "chat", room, text });
                write("");
                await load();
              } catch (e) {
                tell((e as Error).message);
              } finally {
                lock(false);
              }
            }}
          >
            <input
              aria-label="Сообщение"
              maxLength={300}
              disabled={busy}
              placeholder="Сообщение сопернику"
              value={text}
              onChange={(e) => write(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: 10,
                color: "#eee",
                background: "#151619",
                border: "1px solid #776044",
              }}
            />
            <button disabled={busy || !text.trim()}>Отправить</button>
          </form>
        )}
        <p role="status">{error}</p>
        <button onClick={() => void load()}>Обновить чат</button>
        <button onClick={() => dialog.current?.close()}>Закрыть чат</button>
      </dialog>
    </>
  );
}
