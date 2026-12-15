"use client";
import Link from "next/link";
import { useEffect, useRef, useState, Fragment } from "react";
import { StateSeal } from "./player/StateSeal";
import { currentState } from "./player/StateContext";
import type { PlatformResult, PlatformResults } from "@/domain/platform-search";
import { WorkspaceIcon } from "./ui/WorkspaceIcon";

export function GlobalSearch({
  close,
  accountId,
}: {
  accountId?: string;
  close: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [choosing, choose] = useState<PlatformResult>();
  const [query, setQuery] = useState("");
  const [state] = useState(() => currentState(accountId));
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
            {
              signal: controller.signal,
              cache: "no-store",
              headers: accountId ? { "X-Context-Account": accountId } : {},
            },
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
  }, [query, state, accountId]);
  function reset() {
    choose(undefined);
    setFailed(false);
    setData(undefined);
    setActive(0);
  }
  function pick(command?: PlatformResult) {
    choose(command);
    setActive(0);
    field.current?.focus();
  }
  const items: PlatformResult[] =
    choosing?.destinations?.map((d) => ({
      id: d.id,
      href: d.href,
      title: d.name,
      detail: choosing.title,
      icon: "flag",
      group: "Действия" as const,
    })) ??
    data?.results ??
    [];
  const option = (i: number) => "command-" + i;
  return (
    <dialog
      ref={modal}
      className="global-search"
      aria-label="Поиск по платформе"
      onCancel={(e) => {
        if (choosing) {
          e.preventDefault();
          pick();
        } else close();
      }}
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
        {choosing && (
          <button className="command-back" onClick={() => pick()}>
            ← Назад · Выберите государство
          </button>
        )}
        <div
          id="commands"
          role="listbox"
          aria-label="Результаты"
          key={query + state + choosing?.id}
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
                {choosing ? (
                  <StateSeal name={r.title} />
                ) : (
                  <WorkspaceIcon name={r.icon} />
                )}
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
                <div role="presentation" className="command-row">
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
                    <button {...props} onClick={() => pick(r)}>
                      {row}
                    </button>
                  )}
                  {r.href && r.destinations && r.destinations.length > 1 && (
                    <button
                      className="command-change"
                      aria-label={"Сменить государство · " + r.title}
                      onClick={() => pick(r)}
                    >
                      Сменить
                    </button>
                  )}
                </div>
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
          ↑ ↓ Выбор　 Enter Открыть　 Esc {choosing ? "Назад" : "Закрыть"}
        </div>
      </div>
    </dialog>
  );
}
