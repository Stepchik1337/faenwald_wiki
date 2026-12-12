"use client";
import Link from "next/link";
import { useEffect, useRef, useState, Fragment } from "react";
import type { PlatformResults } from "@/domain/platform-search";
import { WorkspaceIcon } from "./ui/WorkspaceIcon";

export function GlobalSearch({ close }: { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const selector = useRef<HTMLSelectElement>(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState(
    () =>
      document.querySelector<HTMLElement>(".player-space[data-state-id]")
        ?.dataset.stateId ?? "",
  );
  const [data, setData] = useState<PlatformResults>();
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    field.current?.focus();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch(
            "/api/platform-search?" + new URLSearchParams({ q: query, state }),
            { signal: controller.signal, cache: "no-store" },
          );
          if (!response.ok) throw Error();
          const next: PlatformResults = await response.json();
          if (!controller.signal.aborted) setData(next);
        } catch {
          if (!controller.signal.aborted) setFailed(true);
        }
      },
      query ? 220 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, state]);
  function reset() {
    setFailed(false);
    setData(undefined);
    setActive(0);
  }
  const items = data?.results ?? [];
  const option = (i: number) => "command-" + i;
  return (
    <dialog
      ref={modal}
      className="global-search"
      aria-label="Поиск по платформе"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className="command-input">
          <WorkspaceIcon name="search" />
          <input
            id="global-search"
            ref={field}
            role="combobox"
            aria-controls="commands"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-activedescendant={items[active] ? option(active) : undefined}
            autoComplete="off"
            maxLength={120}
            placeholder="Действия, разделы, статьи…"
            aria-label="Поиск по платформе"
            value={query}
            onChange={(e) => {
              reset();
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (!items.length || e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                document.getElementById(option(active))?.click();
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const index =
                  (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                  items.length;
                setActive(index);
                document
                  .getElementById(option(index))
                  ?.scrollIntoView({ block: "nearest" });
              }
            }}
          />
          <button aria-label="Закрыть поиск" onClick={close}>
            <WorkspaceIcon name="close" />
          </button>
        </div>
        {data && data.states.length > 1 && (
          <select
            ref={selector}
            aria-label="Государство для поиска"
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              reset();
              field.current?.focus();
            }}
          >
            <option value="">Выберите государство</option>
            {data.states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <div
          id="commands"
          role="listbox"
          aria-label="Результаты"
          key={query + state}
        >
          {items.map((r, i) => {
            const props = {
              role: "option",
              id: option(i),
              "aria-selected": active === i,
              onMouseMove: () => setActive(i),
              tabIndex: -1,
            };
            const row = (
              <>
                <WorkspaceIcon name={r.icon} />
                <span>
                  {r.title}
                  <small>{r.detail}</small>
                </span>
                <b aria-hidden>↵</b>
              </>
            );
            return (
              <Fragment key={r.id}>
                {items[i - 1]?.group !== r.group && <h2>{r.group}</h2>}
                {r.href ? (
                  <Link
                    {...props}
                    href={r.href}
                    prefetch={false}
                    onClick={() => {
                      if (
                        r.href?.startsWith("/admin/guide#") &&
                        location.pathname === "/admin/guide"
                      )
                        location.hash = r.href.split("#")[1];
                      close();
                    }}
                  >
                    {row}
                  </Link>
                ) : (
                  <button {...props} onClick={() => selector.current?.focus()}>
                    {row}
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>
        {!items.length && (
          <p role="status">
            {failed
              ? "Поиск недоступен. Попробуйте ещё раз."
              : data
                ? "Ничего не найдено"
                : "Ищем…"}
          </p>
        )}
        <div className="command-keys">
          ↑ ↓ Выбор　 Enter Открыть　 Esc Закрыть
        </div>
      </div>
    </dialog>
  );
}
