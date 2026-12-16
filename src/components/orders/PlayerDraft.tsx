"use client";
import { OrderRow } from "./OrderRow";
import { draftStatus } from "@/server/order-draft-status";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { gameRequest } from "@/components/GameForms";
import { DocumentEditor } from "./DocumentEditor";

type Draft = {
  id: string;
  turn: string;
  title: string;
  body: string;
  version: number;
  saved: string;
  stale?: boolean;
};
type Turn = { id: string; number: number; status: string };
const prefix = (actor: string, state: string) =>
  `faenwald:orders:${actor}:${state}:`;
const draftKey = (base: string, draft: Draft) =>
  `${base}${draft.id}:${draft.turn}:${draft.version}`;
function drafts(base: string): Draft[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(base))
    .flatMap((key) => {
      try {
        const row = JSON.parse(localStorage.getItem(key) ?? "null");
        return row &&
          /^[a-f0-9-]{36}$/i.test(row.id) &&
          typeof row.turn === "string" &&
          Number.isSafeInteger(row.version) &&
          row.version >= 0 &&
          typeof row.title === "string" &&
          typeof row.body === "string" &&
          typeof row.saved === "string" &&
          key === draftKey(base, row)
          ? [row]
          : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.saved.localeCompare(a.saved));
}

function download(doc: Draft) {
  const url = URL.createObjectURL(
    new Blob([doc.title + "\n\n", doc.body], {
      type: "text/markdown;charset=utf-8",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "order-" + doc.id + ".md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function LocalDrafts({
  actor,
  state,
}: {
  actor: string;
  state: string;
}) {
  const [unavailable, setUnavailable] = useState(false);
  const [items, setItems] = useState<Draft[]>([]);
  useEffect(() => {
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      let local: Draft[] = [];
      try {
        local = drafts(prefix(actor, state));
        setUnavailable(false);
        const matched = [];
        for (let i = 0; i < local.length; i += 64)
          matched.push(
            ...(await draftStatus(
              state,
              local.slice(i, i + 64).map((d) => d.id),
            )),
          );
        if (current !== generation) return;
        const byId = new Map(matched.map((row) => [row.id, row]));
        setItems(
          local.flatMap((item) => {
            const remote = byId.get(item.id);
            if (remote && !item.version) return [];
            return [
              {
                ...item,
                stale:
                  !!item.version &&
                  (remote?.status !== "RETURNED" ||
                    remote.version !== item.version),
              },
            ];
          }),
        );
      } catch {
        if (current === generation) {
          setUnavailable(true);
          setItems(local.map((item) => ({ ...item, stale: true })));
        }
      }
    };
    void refresh();
    window.addEventListener("storage", refresh);
    return () => {
      generation++;
      window.removeEventListener("storage", refresh);
    };
  }, [actor, state]);
  if (!items.length)
    return unavailable ? (
      <p role="alert">Локальные черновики недоступны.</p>
    ) : null;
  return (
    <section className="chancery-drafts">
      <h2>Черновики на этом устройстве</h2>
      <ul>
        {items.map((item) => (
          <li key={draftKey("", item)}>
            {item.stale ? (
              <button type="button" onClick={() => download(item)}>
                {item.title} ·{" "}
                {unavailable ? "Версия не проверена." : "Версия изменилась."}{" "}
                Скачать черновик
              </button>
            ) : (
              <OrderRow
                title={item.title}
                date={item.saved}
                href={
                  item.version
                    ? `/states/${state}/orders/${item.id}?edit=1`
                    : `/states/${state}/orders/new?draft=${item.id}`
                }
              />
            )}
            <button
              type="button"
              onClick={() => {
                if (!window.confirm("Удалить локальный черновик?")) return;
                try {
                  localStorage.removeItem(draftKey(prefix(actor, state), item));
                  setItems((rows) => rows.filter((d) => d !== item));
                } catch {
                  /* The editor reports inaccessible storage. */
                }
              }}
            >
              <ActionIcon name="trash" />
              Удалить
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlayerDraft({
  actor,
  state,
  id,
  turns,
  back,
  initial,
}: {
  actor: string;
  state: string;
  id: string;
  turns: Turn[];
  back?: string | null;
  initial?: { title: string; body: string; turn: string; version: number };
}) {
  const [collapsed, collapse] = useState(false);
  const active = turns.find((turn) => turn.status === "ACTIVE");
  const base = prefix(actor, state);
  const router = useRouter();
  const [value, setValue] = useState<Draft>(() => ({
    id,
    turn: active?.id ?? turns[0]?.id ?? "",
    title: "",
    body: "",
    version: 0,
    ...initial,
    saved: "",
  }));
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState("");
  const [storageFailed, setStorageFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(value);
  const pending = useRef(false);
  const sending = useRef(false);
  const storedKey = useRef("");
  const lastSaved = useRef("");
  function persist() {
    if (!pending.current) return true;
    try {
      const record = { ...latest.current, saved: new Date().toISOString() };
      const key = draftKey(base, record);
      if (
        storedKey.current &&
        localStorage.getItem(storedKey.current) !== lastSaved.current
      ) {
        setError(
          "Черновик изменён в другой вкладке. Скачайте свою копию перед обновлением.",
        );
        setStorageFailed(true);
        return false;
      }
      const serialized = JSON.stringify(record);
      localStorage.setItem(key, serialized);
      lastSaved.current = serialized;
      if (storedKey.current && storedKey.current !== key)
        localStorage.removeItem(storedKey.current);
      storedKey.current = key;
      pending.current = false;
      setSaved(record.saved);
      setStorageFailed(false);
      return true;
    } catch {
      setStorageFailed(true);
      return false;
    }
  }
  useEffect(() => {
    try {
      const restored = drafts(base).find(
        (row) => row.id === id && row.version === (initial?.version ?? 0),
      );
      if (restored) {
        storedKey.current = draftKey(base, restored);
        lastSaved.current = localStorage.getItem(storedKey.current) ?? "";
        latest.current = restored;
        setValue(restored);
        setSaved(restored.saved);
        setDirty(true);
      }
    } catch {
      setStorageFailed(true);
    }
    setReady(true);
  }, [base, id, initial?.version]);
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(persist, 450);
    return () => window.clearTimeout(timer);
    // Persist the most recent text, including changes made between renders.
  }, [value, dirty]);
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (!persist() || sending.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const close = () => {
      persist();
    };
    const navigate = (event: MouseEvent) => {
      if (
        !(event.target instanceof Element) ||
        !event.target.closest("a[href]")
      )
        return;
      if (
        !persist()
          ? !window.confirm(
              "Текст не сохранён на устройстве. Покинуть редактор?",
            )
          : storedKey.current &&
            event.target.closest(".player-context") &&
            !window.confirm(
              "Черновик приказа сохранён на устройстве. Сменить государство?",
            )
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const hide = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", hide);
    document.addEventListener("click", navigate, true);
    window.addEventListener("beforeunload", leaving);
    window.addEventListener("pagehide", close);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("click", navigate, true);
      window.removeEventListener("beforeunload", leaving);
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [base]);
  function update(patch: Partial<Draft>) {
    latest.current = { ...latest.current, ...patch };
    pending.current = true;
    setValue(latest.current);
    setSaved("");
    setDirty(true);
  }
  return (
    <form
      className="order-workspace"
      data-collapsed={collapsed}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.code === "KeyS") {
          e.preventDefault();
          persist();
        }
        if ((e.metaKey || e.ctrlKey) && e.code === "KeyK") {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget
            .querySelector<HTMLButtonElement>('[aria-label="Вставить ссылку"]')
            ?.click();
        }
        if (e.key === "Enter" && e.target instanceof HTMLInputElement)
          e.preventDefault();
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending.current || !ready || !latest.current.body.trim()) return;
        sending.current = true;
        setBusy(true);
        setError("");
        persist();
        try {
          const doc = latest.current;
          await gameRequest(
            `/api/states/${state}/orders/${id}`,
            "POST",
            doc.version
              ? {
                  action: "revise",
                  version: doc.version,
                  title: doc.title,
                  body: doc.body,
                }
              : {
                  action: "submit",
                  turn: doc.turn,
                  title: doc.title,
                  body: doc.body,
                },
          );
          pending.current = false;
          try {
            if (
              storedKey.current &&
              localStorage.getItem(storedKey.current) === lastSaved.current
            )
              localStorage.removeItem(storedKey.current);
          } catch {
            setStorageFailed(true);
          }
          setDirty(false);
          router.replace(
            `/states/${state}/orders/${id}` +
              (back ? "?" + new URLSearchParams({ registryFrom: back }) : ""),
          );
          router.refresh();
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Не удалось подать приказ.",
          );
        } finally {
          sending.current = false;
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={!ready || busy}>
        {" "}
        <div className="order-toolbar">
          <Link href={back || `/states/${state}/orders`}>← Канцелярия</Link>
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? "Развернуть" : "Свернуть"}
          </button>
          <button
            type="button"
            hidden={collapsed && !storageFailed && !error}
            onClick={() => download(value)}
          >
            Скачать .md
          </button>
          <p role="status" hidden={collapsed && !storageFailed}>
            {storageFailed
              ? "Не удалось сохранить текст на устройстве."
              : saved
                ? `Черновик на устройстве · ${new Date(saved).toLocaleTimeString("ru-RU")}`
                : "Черновик · только на устройстве"}
          </p>
          <button
            type="submit"
            className="button"
            disabled={!value.turn || !value.title.trim() || !value.body.trim()}
          >
            <ActionIcon name="send" />
            {busy
              ? "Подаём приказ…"
              : initial
                ? "Подать новую редакцию"
                : "Подать приказ"}
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <label className="writing-title">
          <input
            placeholder="Заголовок приказа"
            aria-label="Заголовок"
            required
            maxLength={160}
            value={value.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        {!initial && (
          <label>
            Игровой ход
            <select
              required
              value={value.turn}
              onChange={(e) => update({ turn: e.target.value })}
            >
              {!turns.length && (
                <option value="">Игровой календарь ещё не настроен</option>
              )}
              {value.turn &&
                !turns.some(({ id: turn }) => turn === value.turn) && (
                  <option value={value.turn}>Ход локального черновика</option>
                )}
              {turns.map((turn) => (
                <option key={turn.id} value={turn.id}>
                  Ход {turn.number}
                </option>
              ))}
            </select>
          </label>
        )}
        {active && value.turn !== active.id && (
          <p>Черновик относится к предыдущему ходу.</p>
        )}
        <DocumentEditor
          immersive
          disabled={!ready || busy}
          value={value.body}
          change={(body) => update({ body })}
          label="Текст приказа"
        />
      </fieldset>
    </form>
  );
}
