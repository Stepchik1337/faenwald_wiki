"use client";

import { RouteHint } from "../ui/RouteHint";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OfficeGroup } from "@/domain/office-navigation";
import "./admin-shell.css";

import { WorkspaceIcon as AdminIcon } from "../ui/WorkspaceIcon";
export function AdminShell({
  children,
  groups,
}: {
  children: ReactNode;
  groups: OfficeGroup[];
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
                    <RouteHint />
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
      <button
        className="admin-drawer-button"
        type="button"
        aria-label="Открыть административную навигацию"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
      >
        <AdminIcon name="menu" /> Меню управления
      </button>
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
