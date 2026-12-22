"use client";
import { useState } from "react";
import {
  metadataFields,
  relationTypes,
  metadataSchemaFor,
  contentSchema,
  type Content,
} from "@/domain/content";
import { label } from "@/domain/i18n";
import type { LinkTarget } from "./Markdown";
import { Dialog } from "./Dialog";

export function ArticleFields({
  content,
  targets,
  update,
  advanced = false,
}: {
  content: Content;
  targets: LinkTarget[];
  advanced?: boolean;
  update: <K extends keyof Content>(key: K, value: Content[K]) => void;
}) {
  const { metadata, relations } = content;
  const point = metadata.atlas as
    Partial<Record<"x" | "y" | "from" | "to", number>> | undefined;
  const [raw, setRaw] = useState<{
    key: "metadata" | "relations";
    text: string;
  } | null>(null);
  const [error, setError] = useState("");
  function setField(key: string, value: unknown) {
    const next = { ...metadata };
    if (value === "" || (Array.isArray(value) && !value.length))
      delete next[key];
    else next[key] = value;
    update("metadata", next);
  }
  function edit(index: number, patch: Partial<Content["relations"][number]>) {
    update(
      "relations",
      relations.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  }
  function options(values: string[]) {
    return (
      <>
        {values
          .filter((id) => !targets.some((t) => t.id === id))
          .map((id) => (
            <option key={id} value={id}>
              Сохранённая ссылка · {id}
            </option>
          ))}
        {targets.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title} · {t.id}
          </option>
        ))}
      </>
    );
  }
  return (
    <details className="editor-settings">
      <summary>Карточка и связи · {label(content.type)}</summary>
      <div className="wiki-fields">
        <label>
          Подтип
          <input
            value={String(metadata.subtype ?? "")}
            maxLength={100}
            onChange={(e) => setField("subtype", e.target.value)}
          />
        </label>
        <label>
          Источники и литература
          <textarea
            maxLength={4000}
            value={String(metadata.bibliography ?? "")}
            onChange={(e) => setField("bibliography", e.target.value)}
          />
        </label>
        <details>
          <summary>Исторический атлас</summary>
          <p>
            Координаты от 0 до 100% от левого верхнего угла. Укажите обе
            координаты. Годы начала и окончания необязательны.
          </p>
          <div className="relation-edit">
            {(["x", "y", "from", "to"] as const).map((key) => {
              const coord = key === "x" || key === "y";
              return (
                <label key={key}>
                  {
                    {
                      x: "По горизонтали, %",
                      y: "По вертикали, %",
                      from: "Первый год",
                      to: "Последний год",
                    }[key]
                  }
                  <input
                    type="number"
                    step={coord ? "any" : 1}
                    min={coord ? 0 : -100000}
                    max={coord ? 100 : 100000}
                    value={point?.[key] ?? ""}
                    onChange={(e) => {
                      const next = { ...point };
                      if (e.target.value === "") delete next[key];
                      else next[key] = e.target.valueAsNumber;
                      setField("atlas", Object.keys(next).length ? next : "");
                    }}
                  />
                </label>
              );
            })}
          </div>
        </details>
        {metadataFields(content.type).map(({ key, kind }) => {
          const value = metadata[key];
          const values = Array.isArray(value)
            ? value
            : typeof value === "string"
              ? [value]
              : [];
          return (
            <label key={key}>
              {label(key)}
              {kind === "text" ? (
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={String(value ?? "")}
                  onChange={(e) => setField(key, e.target.value)}
                />
              ) : kind === "one" ? (
                <select
                  value={values[0] ?? ""}
                  onChange={(e) => setField(key, e.target.value)}
                >
                  <option value="">Не указано</option>
                  {options(values)}
                </select>
              ) : (
                <select
                  multiple
                  value={values}
                  onChange={(e) =>
                    setField(
                      key,
                      Array.from(e.target.selectedOptions, (o) => o.value),
                    )
                  }
                >
                  {options(values)}
                </select>
              )}
            </label>
          );
        })}
        <strong>Связанные объекты</strong>
        {relations.map((r, i) => (
          <div className="relation-edit" key={i}>
            <label>
              Связь
              <select
                value={r.type}
                onChange={(e) =>
                  edit(i, { type: e.target.value as typeof r.type })
                }
              >
                {relationTypes.map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Статья
              <select
                value={r.target}
                onChange={(e) => edit(i, { target: e.target.value })}
              >
                <option value="" disabled>
                  Выберите статью
                </option>
                {options(r.target ? [r.target] : [])}
              </select>
            </label>
            {(["starts", "ends"] as const).map((k) => (
              <label key={k}>
                {k === "starts" ? "Начало" : "Окончание"}
                <input
                  maxLength={100}
                  value={r[k] ?? ""}
                  onChange={(e) =>
                    edit(i, { [k]: e.target.value || undefined })
                  }
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() =>
                update(
                  "relations",
                  relations.filter((_, idx) => idx !== i),
                )
              }
            >
              Убрать связь
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={!targets.length || relations.length >= 100}
          onClick={() =>
            update("relations", [
              ...relations,
              { type: "related_to", target: "", metadata: {} },
            ])
          }
        >
          ＋ Добавить связь
        </button>
        {advanced &&
          (["metadata", "relations"] as const).map((key) => (
            <button
              type="button"
              key={key}
              onClick={() => {
                setRaw({ key, text: JSON.stringify(content[key], null, 2) });
                setError("");
              }}
            >
              {key === "metadata" ? "Карточка" : "Связи"} · JSON
            </button>
          ))}
        {raw && (
          <Dialog title="Расширенные настройки" onClose={() => setRaw(null)}>
            <textarea
              aria-label="JSON"
              rows={10}
              value={raw.text}
              onChange={(e) => setRaw({ ...raw, text: e.target.value })}
            />
            {error && <p role="alert">{error}</p>}
            <button
              type="button"
              onClick={() => {
                try {
                  const value = JSON.parse(raw.text);
                  if (raw.key === "metadata")
                    update(
                      "metadata",
                      metadataSchemaFor(content.type).parse(value),
                    );
                  else
                    update(
                      "relations",
                      contentSchema.shape.relations.parse(value),
                    );
                  setRaw(null);
                } catch {
                  setError(
                    "Проверьте синтаксис JSON, названия полей и идентификаторы статей.",
                  );
                }
              }}
            >
              Применить
            </button>
          </Dialog>
        )}
      </div>
    </details>
  );
}
