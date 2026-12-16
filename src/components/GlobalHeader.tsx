import {NotificationCenter} from "./NotificationCenter";
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActionIcon, WorkspaceIcon } from "./ui/WorkspaceIcon";
import { WorkspaceMode } from "./WorkspaceMode";
import { Monogram } from "./Monogram";
import { AccountMenu } from "./AccountMenu";
import { PlatformNavigation } from "./PlatformNavigation";
import { GlobalSearch } from "./GlobalSearch";

export function GlobalHeader({
  accountId,
  name,
  administration,
  wiki,
}: {
  accountId?: string;
  name?: string;
  administration: boolean;
  wiki: boolean;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [nav, setNav] = useState(false);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    function close() {
      setNav(false);
      bar.current?.querySelector("details")?.removeAttribute("open");
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close();
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === "KeyK" || e.key.toLowerCase() === "k")
      ) {
        e.preventDefault();
        close();
        setOpen(true);
      }
    }
    function outside(e: MouseEvent) {
      const target = e.target as Element;
      if (!target.closest(".global-bar summary"))
        bar.current?.querySelector("details")?.removeAttribute("open");
      if (!target.closest(".platform-toggle")) setNav(false);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("click", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("click", outside);
    };
  }, []);
  return (
    <>
      <header className="global-bar" ref={bar}>
        <Link className="brand" href="/" aria-label="FAENWALD WPG">
          <Monogram />
          <span className="brand-wordmark">
            FAENWALD <span>WPG</span>
          </span>
        </Link>
        <button
          className="platform-toggle"
          aria-label="Разделы платформы"
          aria-expanded={nav}
          aria-controls="global-nav"
          onClick={() => setNav(!nav)}
        >
          <WorkspaceIcon name={nav ? "close" : "menu"} />
        </button>
        <PlatformNavigation open={nav} profile={!!name} />
        <div role="search">
          <button
            className="search-trigger"
            aria-label="Поиск по платформе"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => setOpen(true)}
          >
            <WorkspaceIcon name="search" />
            <span>Поиск по платформе</span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
        {path.startsWith("/a/") && <WorkspaceMode />}
        <Link
          className="platform-help"
          href={wiki ? "/admin/guide" : "/help"}
          aria-label={
            wiki ? "Руководство администратора" : "Руководство игрока"
          }
        >
          <WorkspaceIcon name="help" />
        </Link>
        {accountId && <NotificationCenter quick key={accountId}/>}
        {name ? (
          <AccountMenu
            name={name}
            administration={administration}
            wiki={wiki}
          />
        ) : (
          <>
            <Link href="/login">
              <ActionIcon name="login" />
              Войти
            </Link>
            <Link className="register-link" href="/register">
              <ActionIcon name="profile" />
              Регистрация
            </Link>
          </>
        )}
      </header>
      {open && (
        <GlobalSearch
          accountId={accountId}
          key={path + accountId}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
