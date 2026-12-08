"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";
export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="login">
      <p className="eyebrow">РЕДАКЦИЯ FAENWALD WIKI</p>
      <h1>Вход</h1>
      <p>
        Доступ предоставляется администратором. Публичная регистрация отключена.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const data = new FormData(e.currentTarget);
          const result = await signIn("credentials", {
            email: data.get("email"),
            password: data.get("password"),
            redirect: false,
          });
          if (result?.ok) location.assign("/admin");
          else {
            setError(
              "Не удалось войти. Проверьте учётные данные или повторите позже.",
            );
            setBusy(false);
          }
        }}
      >
        <label>
          Email
          <input type="email" name="email" autoComplete="username" required />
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
          {busy ? "Вход…" : "Войти"}
        </button>
        <p className="error" role="alert">
          {error}
        </p>
      </form>
    </section>
  );
}
