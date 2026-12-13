"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import Link from "next/link";
import { useState } from "react";

export default function Register() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="login">
      <h1>Регистрация</h1>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage("");
          const fields = Object.fromEntries(new FormData(event.currentTarget));
          try {
            const response = await fetch("/api/register", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(fields),
            });
            if (response.ok) location.assign("/login");
            else
              setMessage(
                (await response.json()).error ?? "Регистрация не удалась.",
              );
          } catch {
            setMessage("Не удалось связаться с сервером.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Логин
          <input
            name="login"
            autoComplete="username"
            minLength={3}
            maxLength={32}
            required
          />
        </label>
        <label>
          Пароль
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
          />
        </label>
        <label>
          Подтверждение пароля
          <input
            name="confirmation"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            required
          />
        </label>
        <p>
          Логин — латиница, цифры, дефис или подчёркивание. Пароль — минимум 12
          символов.
        </p>
        <button className="primary" disabled={busy}>
          <ActionIcon name="plus" /> {busy ? "Регистрация…" : "Создать аккаунт"}
        </button>
        {message && (
          <p className="error" role="alert">
            {message}
          </p>
        )}
      </form>
      <Link href="/login">Уже есть аккаунт</Link>
    </section>
  );
}
