"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { gameRequest } from "@/components/GameForms";
import { reviewLabels } from "@/domain/administration";

export function ReviewNoteForm({
  reportId,
  expected,
  status,
  comment,
}: {
  reportId: string;
  expected: string | null;
  status?: keyof typeof reviewLabels;
  comment?: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="office-note-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const values = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        setMessage("");
        try {
          await gameRequest(`/api/manage/review/${reportId}`, "POST", {
            expected,
            status: values.get("status"),
            comment: values.get("comment"),
          });
          setMessage("Отметка сохранена.");
          router.refresh();
        } catch (failure) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Не удалось сохранить отметку.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Отметка
        <select name="status" defaultValue={status ?? "SEEN"}>
          {Object.entries(reviewLabels).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Внутренний комментарий
        <textarea
          name="comment"
          rows={3}
          maxLength={2000}
          defaultValue={comment ?? ""}
        />
      </label>
      <button disabled={busy}>
        {status ? "Сохранить отметку" : "Отметить ознакомление"}
      </button>
      <span role="status">{message}</span>
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
