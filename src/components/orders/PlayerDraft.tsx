"use client";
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

export function LocalDrafts({
  actor,
  state,
}: {
  actor: string;
  state: string;
}) {
  const [items, setItems] = useState<Draft[]>([]);
  useEffect(() => {
    const refresh = () => {
      try {
        setItems(drafts(prefix(actor, state)));
      } catch {
        setItems([]);
      }
    };
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [actor, state]);
  return (
    <section>
      <h2>Черновики на этом устройстве</h2>
      {!items.length ? (
        <p>Сохранённых черновиков пока нет.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={draftKey("", item)}>
              <Link
                href={
                  item.version
                    ? `/states/${state}/orders/${item.id}#revision`
                    : `/states/${state}/orders/new?draft=${item.id}`
                }
              >
                {item.title || "Приказ без заголовка"}
              </Link>{" "}
              · {new Date(item.saved).toLocaleString("ru-RU")}{" "}
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm("Удалить локальный черновик?")) return;
                  try {
                    localStorage.removeItem(
                      draftKey(prefix(actor, state), item),
                    );
                    setItems(drafts(prefix(actor, state)));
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
      )}
    </section>
  );
}

export function PlayerDraft({
  actor,
  state,
  id,
  turns,
  initial,
}: {
  actor: string;
  state: string;
  id: string;
  turns: Turn[];
  initial?: { title: string; body: string; turn: string; version: number };
}) {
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
  function persist() {
    if (!pending.current) return true;
    try {
      const record = { ...latest.current, saved: new Date().toISOString() };
      const key = draftKey(base, record);
      localStorage.setItem(key, JSON.stringify(record));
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
    document.addEventListener("click", navigate, true);
    window.addEventListener("beforeunload", leaving);
    window.addEventListener("pagehide", close);
    return () => {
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
    setDirty(true);
  }
  return (
    <form
      className="order-workspace"
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending.current) return;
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
            if (storedKey.current) localStorage.removeItem(storedKey.current);
          } catch {
            setStorageFailed(true);
          }
          setDirty(false);
          if (doc.version) router.refresh();
          router.push(`/states/${state}/orders/${id}`);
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
        <label>
          Заголовок
          <input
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
          value={value.body}
          change={(body) => update({ body })}
          label="Текст приказа"
        />
        <div className="order-toolbar">
          <p role="status">
            {storageFailed
              ? "Не удалось сохранить текст на устройстве."
              : saved
                ? `Черновик на устройстве · ${new Date(saved).toLocaleTimeString("ru-RU")}`
                : "Черновик хранится на этом устройстве. Синхронизация между устройствами не выполняется."}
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
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
