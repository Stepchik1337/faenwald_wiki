"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { provinceKinds, type Province } from "@/domain/provinces";
import css from "./registry.module.css";

function useMutation() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  function send(payload: object, redirect?: string) {
    setMessage("");
    start(async () => {
      try {
        const res = await fetch("/api/manage/provinces", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessage(data.error);
          return;
        }
        if (redirect) router.replace(redirect);
        else setMessage("Добавлено провинций · " + data.created);
        router.refresh();
      } catch {
        setMessage("Не удалось подтвердить запись. Обновите страницу.");
      }
    });
  }
  return { message, pending, send };
}
export function Import() {
  const { message, pending, send } = useMutation();
  return (
    <div>
      <button disabled={pending} onClick={() => send({ action: "import" })}>
        Импортировать v2
      </button>
      <div role="status">{message}</div>
    </div>
  );
}
export function Editor({
  row,
  back,
}: {
  row: Province;
  back: React.ComponentProps<typeof Link>["href"];
}) {
  const { message, pending, send } = useMutation();
  return (
    <form
      className={css.editor}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        send(
          {
            id: row.id,
            version: row.version,
            name: form.get("name"),
            aliases: String(form.get("aliases"))
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean),
            kind: form.get("kind"),
            article: String(form.get("article")).trim() || null,
            archived: form.has("archived"),
          },
          "/manage/provinces?id=" + row.id,
        );
      }}
    >
      <strong>
        Провинция №{row.id} · Версия {row.version}
      </strong>
      <label>
        Название
        <input name="name" required maxLength={120} defaultValue={row.name} />
      </label>
      <label>
        Альтернативные названия, по одному в строке
        <textarea name="aliases" defaultValue={row.aliases.join("\n")} />
      </label>
      <label>
        Тип
        <select name="kind" defaultValue={row.kind}>
          {Object.entries(provinceKinds).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        ID открытой статьи
        <input
          name="article"
          placeholder="FW-ART-000001"
          defaultValue={row.article ?? ""}
        />
      </label>
      <label>
        <input type="checkbox" name="archived" defaultChecked={row.archived} />{" "}
        В архиве
      </label>
      <div role="status">{message}</div>
      <div>
        <button disabled={pending}>Сохранить</button>{" "}
        <Link href={back}>Закрыть</Link>
      </div>
    </form>
  );
}
