"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Monogram } from "@/components/Monogram";
import { AccountMenu } from "@/components/AccountMenu";
import type { OfficeGroup, OfficeIcon } from "@/domain/office-navigation";
import "./admin-shell.css";

const paths: Record<
  OfficeIcon | "menu" | "close" | "help" | "external",
  string
> = {
  home: "M3 10l9-7 9 7v11H3z M9 21v-7h6v7",
  flag: "M5 22V3m0 1h14l-3 5 3 5H5",
  scroll: "M6 4h13v13H7a2 2 0 0 0 0 4h12M6 4a2 2 0 0 0-2 2v13m5-11h7m-7 4h7",
  chart: "M4 20h17M6 17v-6m5 6V7m5 10V4m5 13V9",
  calendar: "M3 6h18v15H3zM7 3v6m10-6v6M3 11h18",
  scales: "M12 3v17M7 21h10M4 7h16M6 7l-4 8h8zm12 0l-4 8h8z",
  sliders: "M4 6h5m5 0h6M4 12h10m5 0h1M4 18h2m5 0h9M9 4v4m5 2v4m-8 2v4",
  book: "M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2zm0 0v15",
  plus: "M12 5v14M5 12h14",
  layers: "M12 3l10 5-10 5L2 8zm-10 9l10 5 10-5M2 16l10 5 10-5",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm5-4a4 4 0 0 1 0 8",
  shield: "M12 22c4-2 8-5 8-11V5l-8-3-8 3v6c0 6 4 9 8 11zm0-13v5",
  list: "M8 5h13M8 12h13M8 19h13M3 5h1m-1 7h1m-1 7h1",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 3h.01",
  external: "M13 3h8v8m0-8L10 14m11 1v6H3V3h6",
};

function AdminIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function AdminShell({
  children,
  groups,
  name,
  guide,
  administration,
}: {
  children: ReactNode;
  groups: OfficeGroup[];
  name: string;
  guide: boolean;
  administration: boolean;
}) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    try {
      setCompact(localStorage.getItem("faenwald:office:compact") === "1");
    } catch {}
    const desktop = matchMedia("(min-width: 861px)");
    const closeOnDesktop = () => {
      if (desktop.matches) drawer.current?.close();
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  const within = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");
  const navigation = (close?: () => void) => (
    <nav aria-label="Административная навигация">
      {groups.map((group) => (
        <section key={group.label}>
          <h2>{group.label}</h2>
          <ul>
            {group.links.map(({ href, label, icon, exact, alternate }) => {
              const selected =
                (exact ? pathname === href : within(href)) ||
                Boolean(alternate && within(alternate));
              return (
                <li key={href}>
                  <Link
                    href={href}
                    title={label}
                    aria-current={selected ? "page" : undefined}
                    onClick={close}
                  >
                    <AdminIcon name={icon} />
                    <span>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
  return (
    <div className="office-shell admin-shell" data-compact={compact}>
      <header className="admin-topbar">
        <button
          className="admin-drawer-button"
          type="button"
          aria-label="Открыть административную навигацию"
          aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}
        >
          <AdminIcon name="menu" />
        </button>
        <Link
          href={administration ? "/manage" : "/admin"}
          className="admin-brand"
          aria-label="FAENWALD WIKI"
        >
          <Monogram />
          <span>FAENWALD WIKI</span>
        </Link>
        <form action="/catalog" role="search">
          <input
            id="global-search"
            type="search"
            name="q"
            placeholder="Поиск по энциклопедии… Ctrl K"
            aria-label="Поиск по энциклопедии"
          />
        </form>
        <div className="admin-top-actions">
          <Link
            href="/catalog"
            aria-label="Открыть энциклопедию"
            title="Открыть энциклопедию"
          >
            <AdminIcon name="external" />
          </Link>
          <Link
            href={
              guide
                ? "/admin/guide"
                : "https://github.com/Stepchik1337/faenwald_wiki/blob/main/docs/administration-office.md"
            }
            aria-label="Руководство администратора"
            title="Руководство администратора"
          >
            <AdminIcon name="help" />
          </Link>
          <AccountMenu name={name} administration={false} />
        </div>
      </header>
      <aside className="admin-sidebar">
        {navigation()}
        <button
          className="admin-collapse"
          type="button"
          aria-label={compact ? "Развернуть меню" : "Свернуть меню"}
          aria-expanded={!compact}
          onClick={() => {
            setCompact(!compact);
            try {
              localStorage.setItem(
                "faenwald:office:compact",
                compact ? "0" : "1",
              );
            } catch {}
          }}
        >
          <AdminIcon name="menu" />
          <span>Свернуть меню</span>
        </button>
      </aside>
      <dialog
        ref={drawer}
        className="admin-drawer"
        aria-label="Административное меню"
        onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current?.close();
        }}
      >
        <div className="admin-drawer-inner">
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={() => drawer.current?.close()}
          >
            <AdminIcon name="close" />
          </button>
          {navigation(() => drawer.current?.close())}
        </div>
      </dialog>
      <main id="content" className="admin-content">
        {children}
      </main>
    </div>
  );
}
