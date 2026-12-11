"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { TurnCommand } from "@/domain/game-turns";

export function TurnForm({
  action,
  turnId,
  revision,
  children,
  label,
}: {
  action: TurnCommand["action"];
  turnId?: string;
  revision?: number;
  children?: ReactNode;
  label: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (
      action === "force" &&
      !window.confirm("Завершить текущий ход и сразу начать следующий?")
    )
      return;
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const date = () => `${values.get("endsAt")}:00Z`;
    const schedule = () => ({
      years: Number(values.get("years")),
      hours: Number(values.get("hours")),
      timeZone: String(values.get("timeZone")).trim(),
    });
    const expected = { turnId, revision };
    const fields = {
      initialize: () => ({
        ...schedule(),
        startYear: Number(values.get("startYear")),
        endsAt: date(),
        name: name || undefined,
      }),
      schedule: () => ({ ...expected, ...schedule(), name: name || null }),
      pause: () => expected,
      resume: () => expected,
      extend: () => ({ ...expected, endsAt: date() }),
      force: () => ({ ...expected, confirmed: true }),
    };
    setMessage("");
    setPending(true);
    try {
      const response = await fetch("/api/manage/turns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...fields[action]() }),
      });
      if (response.ok) {
        setMessage("Изменения сохранены.");
        router.refresh();
      } else {
        const { error } = await response.json();
        setMessage(error);
        if (response.status === 409) router.refresh();
      }
    } catch {
      setMessage(
        "Не удалось получить ответ сервера. Обновите страницу, чтобы проверить состояние.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="turn-form" onSubmit={submit}>
      {children}
      <button className="button" disabled={pending}>
        {label}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
