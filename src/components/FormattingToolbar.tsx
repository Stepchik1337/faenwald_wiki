"use client";
import { useState } from "react";
import type { LinkTarget } from "./Markdown";
import { useMarkdownEditor } from "./useMarkdownEditor";
import { ImagePanel } from "./ImagePanel";
import { imageMarkdown } from "@/domain/article-images";
export function FormattingToolbar({
  editor,
  targets,
  onImagePanelChange,
}: {
  editor: ReturnType<typeof useMarkdownEditor>;
  targets: LinkTarget[];
  onImagePanelChange?: (open: boolean) => void;
}) {
  const [images, setImages] = useState(false);
  const range = editor.range;
  function close() {
    setImages(false);
    onImagePanelChange?.(false);
    editor.focus();
  }
  return (
    <>
      <div
        className="formatting-toolbar"
        role="toolbar"
        aria-label="Форматирование текста"
      >
        {(
          [
            ["heading", "Заголовок", "З₂"],
            ["bold", "Жирный", "Ж"],
            ["italic", "Курсив", "К"],
            ["strike", "Зачёркнутый", "З"],
            ["list", "Маркированный список", "☷"],
            ["numbered", "Нумерованный список", "≡"],
            ["quote", "Цитата", "❞"],
          ] as const
        ).map(([kind, title, icon]) => (
          <button
            type="button"
            key={kind}
            aria-label={title}
            title={title}
            className={"format-icon format-" + kind}
            onMouseDown={(e) => e.preventDefault()}
            disabled={images}
            onClick={() => editor.format(kind)}
          >
            <span aria-hidden="true">{icon}</span>
          </button>
        ))}
        <span className="toolbar-separator" />
        <button
          type="button"
          className="format-icon"
          title="Добавить или настроить изображение"
          aria-label="Изображение"
          aria-expanded={images}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setImages(!images);
            onImagePanelChange?.(!images);
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8" cy="8" r="1.5" />
            <path d="m4 18 5-6 4 4 3-5 5 7" />
          </svg>
        </button>
        <button
          type="button"
          className="format-icon"
          aria-label="Отменить изменение"
          title="Отменить · Ctrl+Z"
          onMouseDown={(e) => e.preventDefault()}
          disabled={images}
          onClick={editor.undo}
        >
          ↶
        </button>
        <button
          type="button"
          className="format-icon"
          aria-label="Повторить изменение"
          title="Повторить · Ctrl+Y"
          onMouseDown={(e) => e.preventDefault()}
          disabled={images}
          onClick={editor.redo}
        >
          ↷
        </button>
        {targets.length > 0 && (
          <select
            disabled={images}
            aria-label="Вставить ссылку на статью"
            value=""
            onChange={(e) => {
              const target = targets.find((t) => t.id === e.target.value);
              if (target) {
                const selected = editor.selectedText();
                editor.insert(`[[${target.id}|${selected || target.title}]]`);
              }
            }}
          >
            <option value="">Ссылка на статью…</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {images && (
        <ImagePanel
          text={editor.text}
          selection={{ ...range.current }}
          onClose={close}
          onApply={(data, selection, editing) => {
            const syntax = imageMarkdown(data);
            editor.insert(editing ? syntax : `\n\n${syntax}\n\n`, selection);
            close();
          }}
          onRemove={(selection) => {
            editor.insert("", selection);
            close();
          }}
        />
      )}
    </>
  );
}
