"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { inbox } from "@/server/notifications";
import { notices } from "@/domain/notifications";
import s from "./notices.module.css";

export function NotificationCenter({ quick = false }: { quick?: boolean }) {
  const [data, set] = useState<Awaited<ReturnType<typeof inbox>>>();
  const [error, fail] = useState(false),
    [busy, wait] = useState(false);
  const [unread, filter] = useState(false),
    [kind, type] = useState(""),
    [state, choose] = useState(""),
    [page, go] = useState(1);
  const panel = useRef<HTMLDivElement>(null),
    seq = useRef(0);
  const path = usePathname();
  const load = useCallback(
    async (mark?: number | "all") => {
      const ticket = ++seq.current;
      const q = new URLSearchParams({ kind, state, page: String(page) });
      if (quick) q.set("quick", "1");
      if (unread) q.set("unread", "1");
      wait(true);
      fail(false);
      try {
        const r = await fetch(
          "/api/notifications?" + q,
          mark
            ? {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mark }),
              }
            : { cache: "no-store" },
        );
        if (!r.ok) throw Error();
        const result = await r.json();
        if (ticket === seq.current) {
          set(result);
          if (page > 1 && !result.items.length) go(page - 1);
        }
        if (mark)
          window.dispatchEvent(
            new CustomEvent("inbox-change", { detail: quick }),
          );
      } catch {
        if (ticket === seq.current) {
          fail(true);
          set(undefined);
        }
      } finally {
        if (ticket === seq.current) wait(false);
      }
    },
    [kind, page, quick, state, unread],
  );
  useEffect(() => {
    const refresh = () => void load();
    function change(e: Event) {
      if ((e as CustomEvent).detail !== quick) refresh();
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("inbox-change", change);
    return () => {
      seq.current++;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("inbox-change", change);
    };
  }, [load]);
  useEffect(() => {
    panel.current?.hidePopover();
  }, [path]);
  const list = (
    <section className={s.list} aria-busy={busy}>
      <div className={s.tools}>
        {[false, true].map((value) => (
          <button
            key={String(value)}
            aria-pressed={unread === value}
            onClick={() => {
              filter(value);
              go(1);
            }}
          >
            {value ? "Непрочитанные" : "Все"}
          </button>
        ))}
        {!quick && (
          <>
            <select
              aria-label="Тип уведомления"
              value={kind}
              onChange={(e) => {
                type(e.target.value);
                go(1);
              }}
            >
              <option value="">Все события</option>
              {Object.entries(notices).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Государство"
              value={state}
              onChange={(e) => {
                choose(e.target.value);
                go(1);
              }}
            >
              <option value="">Все государства</option>
              {data?.states.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      {error ? (
        <button onClick={() => load()}>Не удалось загрузить · Повторить</button>
      ) : !data ? (
        <p>Загрузка…</p>
      ) : !data.items.length ? (
        <p>Нет уведомлений по этому фильтру</p>
      ) : (
        data.items.map((item) => (
          <article key={item.id} data-new={!item.read_at}>
            <Link
              onClick={() => panel.current?.hidePopover()}
              href={item.href}
              prefetch={false}
            >
              {notices[item.kind]}
              <small>
                {item.name} ·{" "}
                {new Date(item.created_at).toLocaleString("ru-RU", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </small>
            </Link>
            {!item.read_at && (
              <button disabled={busy} onClick={() => load(item.id)}>
                Отметить прочитанным
              </button>
            )}
          </article>
        ))
      )}
      <div className={s.tools}>
        {!!data?.count && (
          <button disabled={busy} onClick={() => load("all")}>
            Отметить все прочитанными
          </button>
        )}
        {quick ? (
          <Link
            onClick={() => panel.current?.hidePopover()}
            href="/notifications"
          >
            Все уведомления →
          </Link>
        ) : (
          <>
            {page > 1 && <button onClick={() => go(page - 1)}>← Назад</button>}
            {data?.more && (
              <button onClick={() => go(page + 1)}>Далее →</button>
            )}
          </>
        )}
      </div>
    </section>
  );
  if (!quick) return list;
  return (
    <>
      <button
        className={s.bell}
        popoverTarget="inbox"
        aria-label={"Уведомления" + (data ? " · " + data.count : "")}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          aria-hidden
        >
          <path d="M5 10a7 7 0 0 1 14 0c0 5 2 6 2 7H3c0-1 2-2 2-7ZM9 20q3 4 6 0M12 1v2" />
        </svg>
        {!!data?.count && <b>{data.count > 99 ? "99+" : data.count}</b>}
      </button>
      <div
        popover="auto"
        id="inbox"
        ref={panel}
        className={s.popup}
        onToggle={(e) => {
          if (e.newState === "open") void load();
        }}
      >
        <strong>Уведомления</strong>
        {list}
      </div>
    </>
  );
}
