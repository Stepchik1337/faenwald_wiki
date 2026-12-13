"use client";
import { useEffect, useRef, useState } from "react";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import styles from "./battle.module.css";

export function BattleRoom() {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const surface = viewport.current!;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const scale = Math.min(1, width / 1060, height / 650);
      if (scale > 0) surface.style.setProperty("--fit", String(scale));
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);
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
        <span>Локальная тренировка · Обе стороны на одном устройстве</span>
        <button
          type="button"
          aria-pressed={full}
          onClick={() => setFull(!full)}
        >
          {full ? "Выйти · Esc" : "На весь экран"}
        </button>
      </div>
      <div ref={viewport} className={styles.viewport}>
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
            src="/battle-runtime/index.html"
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
      <small className={styles.hint}>
        Для игры поверните устройство горизонтально или откройте страницу на
        компьютере.
      </small>
    </main>
  );
}
