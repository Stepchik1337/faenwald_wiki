"use client";
import { useEffect } from "react";

const key = (account: string) => "faenwald.state." + account;

export function currentState(account?: string) {
  const card = document.querySelector<HTMLElement>(
    ".player-space[data-state-id]",
  );
  if (card) return card.dataset.stateId ?? "";
  if (!account) return "";
  try {
    const saved = localStorage.getItem(key(account));
    return saved && /^[a-f0-9-]{36}$/i.test(saved) ? saved : "";
  } catch {
    return "";
  }
}

// Persist only a card that actually opened, never a click cancelled by a dirty form.
export function StateContext({ account, id }: { account: string; id: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(key(account), id);
    } catch {
      /* Storage is optional. */
    }
  }, [account, id]);
  return null;
}
