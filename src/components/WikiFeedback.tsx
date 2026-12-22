"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Feedback } from "@/server/wiki-feedback";
export function WikiFeedback({
  items,
  article,
  revision,
  moderator,
  signedIn,
}: {
  items: Feedback[];
  article: string;
  revision: number;
  moderator: boolean;
  signedIn: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const router = useRouter();
  async function send(data: Record<string, string>, form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/wiki-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, article, revision }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      form?.reset();
      setMessage(form ? "Отправлено на проверку." : "Решение сохранено.");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не удалось сохранить.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="wiki-feedback">
      <summary>Обсуждение и предложения · {items.length}</summary>
      <p>
        Обсуждение текущей редакции. Комментарии видны всем после проверки.
        Предложения видят автор и модераторы. Принятые предложения редактор
        вносит вручную.
      </p>
      {items.map((item) => (
        <div key={item.id} className="feedback-entry">
          <small>
            {item.kind === "comment" ? "Комментарий" : "Предложение"} ·{" "}
            {item.created_at.slice(0, 10)} ·{" "}
            {
              {
                pending: "На проверке",
                accepted: "Принято",
                rejected: "Отклонено",
              }[item.status]
            }
          </small>
          <p>{item.body}</p>
          {moderator && item.status === "pending" && (
            <div className="actions">
              <button
                disabled={busy}
                onClick={() =>
                  send({ action: "review", id: item.id, decision: "accepted" })
                }
              >
                {item.kind === "comment"
                  ? "Опубликовать комментарий"
                  : "Принять к работе"}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  send({ action: "review", id: item.id, decision: "rejected" })
                }
              >
                Отклонить
              </button>
            </div>
          )}
        </div>
      ))}
      {signedIn ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              fields = new FormData(form);
            void send(
              {
                action: "submit",
                kind: String(fields.get("kind")),
                body: String(fields.get("body")),
              },
              form,
            );
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Тип сообщения
              <select name="kind">
                <option value="comment">Комментарий</option>
                <option value="proposal">Предложить правку</option>
              </select>
            </label>
            <label>
              Сообщение
              <textarea required name="body" maxLength={4000} rows={4} />
            </label>
            <button className="primary">Отправить на проверку</button>
          </fieldset>
        </form>
      ) : (
        <Link href="/login">Войти для участия в обсуждении →</Link>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
