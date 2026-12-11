"use client";
import { useId, useRef, useState } from "react";
import { FormattingToolbar } from "@/components/FormattingToolbar";
import { Markdown } from "@/components/Markdown";
import { useMarkdownEditor } from "@/components/useMarkdownEditor";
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
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const editor = useMarkdownEditor(area, value, change);
  const [mode, setMode] = useState<"edit" | "preview" | "split">("split");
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
          Текст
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
          <FormattingToolbar editor={editor} targets={[]} />
          <div className="game-actions">
            <button
              type="button"
              onClick={() => {
                const address = window.prompt("Адрес ссылки (https://…)");
                if (!address) return;
                try {
                  const url = new URL(address);
                  if (url.protocol !== "https:" && url.protocol !== "http:")
                    return;
                  const text = (editor.selectedText() || "Ссылка").replace(
                    /[\[\]\r\n]/g,
                    " ",
                  );
                  editor.insert(`[${text}](<${url.href}>)`);
                } catch {
                  /* Invalid addresses are left out of the document. */
                }
              }}
            >
              Вставить ссылку
            </button>
            {[1, 2, 3].map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => {
                  const selected = editor.selectedText();
                  editor.insert(
                    `\n${"#".repeat(level)} ${selected || "Заголовок"}\n`,
                  );
                }}
              >
                Заголовок {level}
              </button>
            ))}
          </div>
          <label htmlFor={id}>{label}</label>
          <textarea
            id={id}
            ref={area}
            value={value}
            maxLength={documentLimit}
            onChange={editor.onTextChange}
            onKeyDown={editor.onKeyDown}
            onSelect={editor.capture}
            rows={13}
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
              <Markdown source={value} />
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
