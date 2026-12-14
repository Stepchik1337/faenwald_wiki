"use client";
import { useEffect, useRef, useState } from "react";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import styles from "./battle.module.css";

export function BattleRoom({
  room,
  muster,
  mode,
}: {
  room: string | null;
  muster: boolean;
  mode?: "field" | "training";
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!full) return;
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    const game = frame.current?.contentWindow;
    window.addEventListener("keydown", exit);
    game?.addEventListener("keydown", exit);
    return () => {
      window.removeEventListener("keydown", exit);
      game?.removeEventListener("keydown", exit);
    };
  }, [full, attempt]);
  return (
    <main className={styles.room} id="content" data-full={full}>
      <div className={styles.bar}>
        <h1>
          <ActionIcon name="shield" />
          Тактические сражения
        </h1>
        <a href="/battle" aria-current={!room ? "page" : undefined}>
          <ActionIcon name="flag" /> Тренировка
        </a>
        <a href="/battle?room=new" aria-current={room ? "page" : undefined}>
          <ActionIcon name="users" /> Сетевая игра
        </a>
        <button
          type="button"
          aria-pressed={full}
          onClick={() => setFull(!full)}
        >
          {full ? "Выйти · Esc" : "На весь экран"}
        </button>
      </div>
      <div className={styles.viewport}>
        {failed ? (
          <div role="alert">
            Игра не загрузилась.{" "}
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              Повторить
            </button>
          </div>
        ) : (
          <iframe
            key={attempt}
            ref={frame}
            title="Тактические сражения"
            src={
              room
                ? "/battle-runtime/index.html?room=" +
                  encodeURIComponent(room) +
                  (muster ? "&mode=muster" : "")
                : "/battle-runtime/index.html" +
                  (mode === "field"
                    ? "#/hex-grid"
                    : mode === "training"
                      ? "?training=1#/active-battle"
                      : "")
            }
            onLoad={(e) => {
              const el = e.currentTarget;
              // React in the frame may commit after the browser fires load.
              window.setTimeout(() => {
                if (
                  frame.current === el &&
                  !el.contentDocument?.querySelector("#root > *")
                )
                  setFailed(true);
              }, 3000);
            }}
          />
        )}
      </div>
    </main>
  );
}
