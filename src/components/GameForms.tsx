"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

export async function gameRequest(
  url: string,
  method: "POST" | "PATCH" | "PUT",
  data: unknown,
) {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error(
      "Связь с сервером прервалась. Проверьте последнее сохранение перед повтором.",
    );
  }
  const result = await response.json().catch(() => undefined);
  if (!response.ok || result === undefined)
    throw new Error(
      typeof result?.error === "string"
        ? result.error
        : "Сервер не подтвердил операцию. Проверьте последнее сохранение.",
    );
  return result;
}

export function GameForm({
  url,
  method = "POST",
  data,
  label,
  children,
  redirect,
  confirmMessage,
}: {
  url: string;
  method?: "POST" | "PATCH";
  label: string;
  children?: ReactNode;
  data: (fields: Record<string, FormDataEntryValue>) => unknown;
  redirect?: (result: { id: string }) => string;
  confirmMessage?: string;
}) {
  const router = useRouter();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submitting.current ||
      (confirmMessage && !window.confirm(confirmMessage))
    )
      return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await gameRequest(url, method, data(fields));
      setFailed(false);
      if (redirect) router.push(redirect(result));
      else setMessage("Изменения сохранены.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error ? error.message : "Операция не выполнена.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="game-form" onSubmit={submit}>
      {children}
      <button className="button" type="submit" disabled={busy}>
        {busy ? "Сохранение…" : label}
      </button>
      {message && (
        <small
          className={failed ? "error" : undefined}
          role={failed ? "alert" : "status"}
        >
          {message}
        </small>
      )}
    </form>
  );
}
