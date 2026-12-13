"use client";
import { VisualEditor } from "@/components/VisualEditor";
import { useState } from "react";
import { Markdown } from "@/components/Markdown";
import { documentLimit } from "@/domain/game-orders";

export function DocumentEditor({
  value,
  change,
  label,
}: {
  value: string;
  change: (value: string) => void;
  label: string;
}) {
  const [mode, setMode] = useState<"edit" | "preview" | "split">("edit");
  const [expanded, setExpanded] = useState(false);
  return (
    <div
      className={expanded ? "order-editor order-expanded" : "order-editor"}
      onKeyDown={(event) => {
        if (event.key === "Escape") setExpanded(false);
      }}
    >
      <div className="game-actions" aria-label="Режим редактора">
        <button
          type="button"
          aria-pressed={mode === "edit"}
          onClick={() => setMode("edit")}
        >
          Написать
        </button>
        <button
          type="button"
          aria-pressed={mode === "preview"}
          onClick={() => setMode("preview")}
        >
          Предпросмотр
        </button>
        <button
          className="order-split-toggle"
          type="button"
          aria-pressed={mode === "split"}
          onClick={() => setMode("split")}
        >
          Рядом
        </button>
        <button
          type="button"
          aria-pressed={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Свернуть" : "На весь экран"}
        </button>
      </div>
      <div className={mode === "split" ? "order-editor-split" : undefined}>
        <div hidden={mode === "preview"}>
          <VisualEditor
            contents
            label={label}
            value={value}
            change={change}
            limit={documentLimit}
          />
        </div>
        {mode !== "edit" && (
          <div
            className={
              mode === "split"
                ? "order-editor-preview order-split-preview"
                : "order-editor-preview"
            }
          >
            {value.trim() ? (
              <Markdown contents source={value} />
            ) : (
              <p>Здесь появится предварительный просмотр.</p>
            )}
          </div>
        )}
      </div>
      <small>
        {value.length.toLocaleString("ru-RU")} /{" "}
        {documentLimit.toLocaleString("ru-RU")} символов
      </small>
    </div>
  );
}

export function CopyDocument({ text, label }: { text: string; label: string }) {
  const [feedback, setFeedback] = useState("");
  return (
    <span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setFeedback("Скопировано.");
          } catch {
            setFeedback("Копирование недоступно. Выделите текст вручную.");
          }
        }}
      >
        {label}
      </button>{" "}
      <small role="status">{feedback}</small>
    </span>
  );
}
