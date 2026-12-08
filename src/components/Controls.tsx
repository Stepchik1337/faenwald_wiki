"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { label } from "@/domain/i18n";
import { useWikiView } from "./WorkspaceMode";
export function SearchShortcut() {
  const { setWorking } = useWikiView();
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setWorking(true);
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>("#global-search")?.focus(),
        );
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setWorking]);
  return null;
}
export function ArticleActions({ id, title }: { id: string; title: string }) {
  const [favorite, setFavorite] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const saved = JSON.parse(
      localStorage.getItem("favorites") || "[]",
    ) as string[];
    setFavorite(saved.includes(id));
    const recent = JSON.parse(localStorage.getItem("recent") || "[]") as {
      id: string;
      title: string;
    }[];
    localStorage.setItem(
      "recent",
      JSON.stringify(
        [{ id, title }, ...recent.filter((a) => a.id !== id)].slice(0, 10),
      ),
    );
  }, [id, title]);
  return (
    <div className="actions article-actions">
      <button
        onClick={() => {
          const all = JSON.parse(
            localStorage.getItem("favorites") || "[]",
          ) as string[];
          localStorage.setItem(
            "favorites",
            JSON.stringify(
              favorite ? all.filter((x) => x !== id) : [...all, id],
            ),
          );
          setFavorite(!favorite);
        }}
      >
        {favorite ? "★ В избранном" : "☆ В избранное"}
      </button>

      <button
        className="work-only"
        onClick={async () => {
          await navigator.clipboard.writeText(location.href);
          setMessage("Ссылка скопирована");
        }}
      >
        Копировать ссылку
      </button>
      <span role="status">{message}</span>
    </div>
  );
}
export function LocalLibrary({
  articles,
}: {
  articles: { id: string; title: string }[];
}) {
  const [recent, setRecent] = useState<{ id: string; title: string }[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => {
    setRecent(JSON.parse(localStorage.getItem("recent") || "[]"));
    setFavorites(JSON.parse(localStorage.getItem("favorites") || "[]"));
  }, []);
  if (
    !recent.some((a) => articles.some((allowed) => allowed.id === a.id)) &&
    !favorites.some((id) => articles.some((a) => a.id === id))
  )
    return null;
  return (
    <section>
      <h2>Ваша библиотека</h2>
      <p>Недавно просмотренные</p>
      {recent
        .filter((a) => articles.some((allowed) => allowed.id === a.id))
        .map((a) => (
          <Link className="chip" href={"/a/" + a.id} key={a.id}>
            {articles.find((allowed) => allowed.id === a.id)?.title}
          </Link>
        ))}
      <p>Избранное</p>
      {favorites
        .filter((id) => articles.some((allowed) => allowed.id === id))
        .map((id) => (
          <Link className="chip" href={"/a/" + id} key={id}>
            {articles.find((a) => a.id === id)?.title}
          </Link>
        ))}
    </section>
  );
}
export function ExportDialog({
  categories,
  authenticated = false,
}: {
  categories: { id: string; name: string }[];
  authenticated?: boolean;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const modal = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    modal.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => opener.current?.focus();
  }, [open]);
  const [query, setQuery] = useState({
    format: "md",
    spaces: "",
    category: "",
    article: "",
    depth: "0",
    metadata: "1",
    related: "1",
    scope: "public",
  });
  const [count, setCount] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const params = new URLSearchParams(
    Object.entries(query).filter(([, v]) => v),
  );
  const url = "/api/export?" + params;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(url, { method: "HEAD", signal: controller.signal })
        .then((r) => {
          if (r.ok) setCount(Number(r.headers.get("X-Article-Count")));
          else setCount(null);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, open]);
  return (
    <>
      <button
        className="footer-download"
        ref={opener}
        disabled={!ready}
        onClick={() => setOpen(true)}
      >
        Скачать всё
      </button>
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <section
            ref={modal}
            role="dialog"
            aria-modal="true"
            aria-label="Экспорт базы знаний"
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Tab") {
                const elements = e.currentTarget.querySelectorAll<HTMLElement>(
                  "button:not(:disabled),a[href],input,select,textarea",
                );
                const first = elements[0],
                  last = elements[elements.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <button autoFocus onClick={() => setOpen(false)} className="close">
              Закрыть ×
            </button>
            <h2>Экспорт базы знаний</h2>
            <p>
              Только опубликованные материалы с проверкой доступа. До 5 000
              статей и 10 МБ текста.
            </p>
            {authenticated && (
              <label>
                <input
                  type="checkbox"
                  checked={query.scope === "accessible"}
                  onChange={(e) =>
                    setQuery({
                      ...query,
                      scope: e.target.checked ? "accessible" : "public",
                    })
                  }
                />
                Включить доступные мне закрытые публикации
              </label>
            )}
            <label>
              Пространство
              <select
                multiple
                value={query.spaces ? query.spaces.split(",") : []}
                onChange={(e) =>
                  setQuery({
                    ...query,
                    spaces: Array.from(e.target.selectedOptions)
                      .map((o) => o.value)
                      .join(","),
                  })
                }
              >
                {["Lore", "Rules", "Archive"].map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Формат
              <select
                value={query.format}
                onChange={(e) => setQuery({ ...query, format: e.target.value })}
              >
                {["md", "txt", "json", "zip"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Категория
              <select
                value={query.category}
                onChange={(e) =>
                  setQuery({ ...query, category: e.target.value })
                }
              >
                <option value="">Все</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Отдельная статья (постоянный ID)
              <input
                value={query.article}
                onChange={(e) =>
                  setQuery({ ...query, article: e.target.value })
                }
              />
            </label>
            <label>
              Глубина связанных материалов
              <select
                value={query.depth}
                onChange={(e) => setQuery({ ...query, depth: e.target.value })}
              >
                {["0", "1", "2", "3"].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            {(["metadata", "related"] as const).map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={query[k] === "1"}
                  onChange={(e) =>
                    setQuery({ ...query, [k]: e.target.checked ? "1" : "0" })
                  }
                />
                {k === "metadata" ? "Метаданные" : "Список связанных статей"}
              </label>
            ))}
            <p role="status">Статей: {count ?? "—"}</p>
            <a className="button primary" href={url}>
              Скачать
            </a>{" "}
            <p role="status">{message}</p>
          </section>
        </div>
      )}
    </>
  );
}
