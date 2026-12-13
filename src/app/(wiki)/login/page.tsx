"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";
export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="login">
      <p className="eyebrow">FAENWALD WPG</p>
      <h1>Вход</h1>
      <p>
        Войдите по логину. Для прежних учётных записей действует вход по email.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const data = new FormData(e.currentTarget);
          setError("");
          try {
            const result = await signIn("credentials", {
              login: data.get("login"),
              password: data.get("password"),
              redirect: false,
            });
            if (result?.ok) location.assign("/profile");
            else
              setError(
                "Не удалось войти. Проверьте учётные данные или повторите позже.",
              );
          } catch {
            setError("Сервер входа недоступен. Повторите позже.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Логин или email
          <input
            name="login"
            autoComplete="username"
            required
            maxLength={254}
          />
        </label>
        <label>
          Пароль
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            maxLength={200}
          />
        </label>
        <button className="primary" disabled={busy}>
          <ActionIcon name="login" /> {busy ? "Вход…" : "Войти"}
        </button>
        <p className="error" role="alert">
          {error}
        </p>
      </form>
      <Link href="/register">Зарегистрироваться</Link>
    </section>
  );
}
