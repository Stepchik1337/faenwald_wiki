"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const densityKey = "faenwald:table-density";
function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(densityKey, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(densityKey, update);
  };
}
function readDensity() {
  try {
    return localStorage.getItem(densityKey) === "compact";
  } catch {
    return false;
  }
}

export function TableViewport({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const compact = useSyncExternalStore(subscribe, readDensity, () => false);
  const [fallback, setFallback] = useState<boolean | null>(null);
  const dense = fallback ?? compact;
  return (
    <div className="fw-tablebox" data-density={dense ? "compact" : "normal"}>
      <div className="fw-table-toolbar">
        <button
          type="button"
          aria-pressed={dense}
          onClick={() => {
            try {
              localStorage.setItem(densityKey, dense ? "normal" : "compact");
              window.dispatchEvent(new Event(densityKey));
            } catch {
              setFallback(!dense);
            }
          }}
        >
          <ActionIcon name="list" />
          Компактная таблица
        </button>
      </div>
      <div
        className="fw-table-scroll"
        tabIndex={0}
        role="region"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}

type Saved = { name: string; href: string };
export function SavedViews({
  account,
  path,
  current,
}: {
  account: string;
  path: string;
  current: string;
}) {
  const key = "faenwald:registry:" + account + ":" + path;
  const [saved, setSaved] = useState<Saved[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      const records: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(records))
        setSaved(
          records
            .filter(
              (item): item is Saved =>
                typeof item?.name === "string" &&
                typeof item?.href === "string" &&
                (item.href === path ||
                  item.href.startsWith(path + "?") ||
                  item.href.startsWith(path + "#")),
            )
            .slice(0, 12),
        );
    } catch {
      setError("Сохранённые представления недоступны на этом устройстве.");
    }
  }, [key, path]);
  function write(next: Saved[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      setError("");
    } catch {
      setError("Браузер не разрешил сохранить представление.");
    }
  }
  return (
    <details className="fw-saved">
      <summary>
        Мои представления{saved.length ? ` (${saved.length})` : ""}
      </summary>
      <ul>
        {saved.map((entry) => (
          <li key={entry.name}>
            <Link href={entry.href}>{entry.name}</Link>
            <button
              type="button"
              aria-label={"Удалить представление «" + entry.name + "»"}
              onClick={() =>
                write(saved.filter((item) => item.name !== entry.name))
              }
            >
              <ActionIcon name="trash" />
              Удалить
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const label = name.trim();
          if (!label) return;
          const next = [
            ...saved.filter((entry) => entry.name !== label),
            { name: label, href: current },
          ];
          if (next.length > 12) {
            setError("Удалите одно из 12 представлений перед сохранением.");
            return;
          }
          write(next);
          setName("");
        }}
      >
        <label>
          Название представления
          <input
            required
            maxLength={48}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button type="submit">
          <ActionIcon name="save" />
          Сохранить представление
        </button>
      </form>
      {error && <small role="alert">{error}</small>}
    </details>
  );
}
