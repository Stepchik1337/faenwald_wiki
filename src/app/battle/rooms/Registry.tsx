"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import s from "./rooms.module.css";

const status = {
  waiting: "Ожидание соперника",
  active: "Идёт бой",
  deploying: "Расстановка",
  finished: "Завершена",
  closed: "Закрыта",
};
type Room = {
  room: string;
  missing?: boolean;
  status: keyof typeof status;
  created: number;
  updated: number;
  revision: number;
  visit: number;
  online: number;
  eligible: boolean;
  players: string[];
  title: string;
};
async function request(data: object) {
  const r = await fetch("/api/battle-room", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ v: 1, ...data }),
  });
  const body = await r.json();
  if (!r.ok) throw Error(body.error || "Доступ запрещён");
  return body;
}
const date = (v: number) =>
  v
    ? new Date(v).toLocaleString("ru-RU", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Нет данных";
export function Registry() {
  const [rooms, set] = useState<Room[]>([]),
    [more, next] = useState(false),
    [selected, select] = useState<string[]>([]),
    [results, report] = useState<string[]>([]),
    [error, fail] = useState(false),
    [busy, wait] = useState(false),
    [loading, load] = useState(true),
    [refresh, reload] = useState(0);
  useEffect(() => {
    let current = true;
    const params = new URLSearchParams(location.search);
    load(true);
    fail(false);
    select([]);
    set([]);
    next(false);
    request({
      type: "operations",
      filter: params.get("filter") || "all",
      page: Number(params.get("page") || 1),
    })
      .then((data) => {
        if (current) {
          set(data.rooms);
          next(data.more);
        }
      })
      .catch(() => {
        if (current) fail(true);
      })
      .finally(() => {
        if (current) load(false);
      });
    return () => {
      current = false;
    };
  }, [refresh]);
  const params = useSearchParams();
  const page = Number(params.get("page") || 1),
    filter = params.get("filter") || "all";
  async function close() {
    if (
      !selected.length ||
      !confirm(
        "Закрыть выбранные комнаты (" +
          selected.length +
          ")? История сохранится. Победитель не назначается.",
      )
    )
      return;
    wait(true);
    const messages = [];
    for (const { room, updated, revision, visit, title } of rooms.filter((r) =>
      selected.includes(r.room),
    )) {
      let message;
      try {
        message = (
          await request({
            type: "retire",
            room,
            updated,
            revision,
            visit,
            confirm: true,
          })
        ).message;
      } catch (e) {
        message = e instanceof Error ? e.message : "Нет ответа";
      }
      messages.push(title + " · " + room.slice(0, 8) + " — " + message);
    }
    report(messages);
    wait(false);
    reload((x) => x + 1);
  }
  return (
    <main className={s.registry} id="content">
      <Link href="/battle?room=new">← Сетевая игра</Link>
      <h1>Управление комнатами</h1>
      <p>
        Закрыть можно только комнаты в ожидании соперника без подключений.
        Старые комнаты появляются при открытии личной истории или входе по
        ссылке. Без сохранённой ссылки перечень неполный.
      </p>
      <nav>
        {Object.entries({
          all: "Все",
          waiting: "Ожидают",
          active: "Активные",
          finished: "Завершённые",
          idle: "Ожидают более 7 дней без действий",
        }).map(([k, v]) => (
          <a
            key={k}
            href={"?filter=" + k}
            aria-current={filter === k ? "page" : undefined}
          >
            {v}
          </a>
        ))}
      </nav>
      <div role="status">
        {results.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
      <div className={s.tools}>
        <button disabled={busy || loading} onClick={() => reload((v) => v + 1)}>
          Обновить
        </button>
        <button disabled={busy || loading || !selected.length} onClick={close}>
          Закрыть выбранные · {selected.length}
        </button>
      </div>
      {loading
        ? "Загрузка…"
        : error
          ? "Не удалось загрузить реестр"
          : !rooms.length
            ? "Нет комнат в этой выборке"
            : rooms.map((r) => (
                <label key={r.room}>
                  {r.missing ? (
                    <span>Недоступна · {r.room}</span>
                  ) : (
                    <>
                      <input
                        type="checkbox"
                        disabled={!r.eligible || busy}
                        checked={selected.includes(r.room)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...selected, r.room]
                              : selected.filter((id) => id !== r.room),
                          )
                        }
                      />
                      <span>
                        <strong>{r.title}</strong>
                        <small>{r.room}</small>
                      </span>
                      <span>
                        {status[r.status]}
                        <small>
                          {r.players.join(" · ")} · Подключений {r.online}
                        </small>
                      </span>
                      <span>
                        Активность · {date(r.updated)}
                        <small>Создана · {date(r.created)}</small>
                      </span>
                    </>
                  )}
                </label>
              ))}
      <nav>
        {page > 1 && (
          <a href={"?filter=" + filter + "&page=" + (page - 1)}>← Назад</a>
        )}
        {more && (
          <a href={"?filter=" + filter + "&page=" + (page + 1)}>Далее →</a>
        )}
      </nav>
    </main>
  );
}
