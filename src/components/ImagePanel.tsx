"use client";
import { useEffect, useRef, useState } from "react";
import {
  articleImages,
  articleImageSchema,
  imageMarkdown,
  type ArticleImageData,
  type ImageToken,
} from "@/domain/article-images";
import type { Selection } from "@/domain/markdown-editing";
import { ArticleImage } from "./ArticleImage";
export function ImagePanel({
  text,
  selection,
  onApply,
  onRemove,
  onClose,
}: {
  text: string;
  selection: Selection;
  onApply: (data: ArticleImageData, range: Selection, editing: boolean) => void;
  onRemove: (range: Selection) => void;
  onClose: () => void;
}) {
  const images = articleImages(text);
  const initial = images.find(
    (i) => selection.start >= i.start && selection.start <= i.end,
  );
  const [target, setTarget] = useState<ImageToken | undefined>(initial);
  const blank: ArticleImageData = {
    url: "",
    alt: "",
    caption: "",
    layout: "left",
    size: "small",
  };
  const [data, setData] = useState<ArticleImageData>(initial?.data || blank),
    [error, setError] = useState(""),
    [preview, setPreview] = useState("");
  const urlInput = useRef<HTMLInputElement>(null);
  const valid = articleImageSchema.safeParse(data);
  useEffect(() => {
    urlInput.current?.focus();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPreview(
        articleImageSchema.shape.url.safeParse(data.url).success
          ? data.url
          : "",
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [data.url]);
  function choose(image?: ImageToken) {
    setTarget(image);
    setData(image?.data || blank);
    setError("");
    urlInput.current?.focus();
  }
  return (
    <section
      className="image-panel"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          onClose();
        }
      }}
      aria-label="Вставка и настройка изображений"
    >
      <div className="image-panel-heading">
        <div>
          <strong>
            {target ? "Настроить изображение" : "Добавить изображение"}
          </strong>
          <p>
            Вставьте прямую ссылку, выберите размер и расположение. Текст статьи
            сохранится.
          </p>
        </div>
        <button
          type="button"
          aria-label="Закрыть настройки изображения"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {images.length > 0 && (
        <div
          className="image-gallery"
          role="group"
          aria-label="Изображения в этой статье"
        >
          <button type="button" aria-pressed={!target} onClick={() => choose()}>
            ＋ Новое
          </button>
          {images.map((image, i) => (
            <button
              type="button"
              key={image.start}
              aria-pressed={target?.start === image.start}
              onClick={() => choose(image)}
            >
              <span aria-hidden="true">▧</span>
              {image.data.alt || `Изображение ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className="image-panel-grid">
        <div>
          <label>
            Ссылка на изображение
            <input
              ref={urlInput}
              aria-label="Ссылка на изображение"
              type="url"
              value={data.url}
              placeholder="https://…/image.jpg"
              onChange={(e) => {
                setData({ ...data, url: e.target.value });
                setError("");
              }}
            />
          </label>
          <p className="field-help">
            Нужен адрес самой картинки, а не страницы сайта. Подойдут JPEG, PNG,
            WebP, GIF и другие форматы, поддерживаемые браузером.
          </p>
          <label>
            Описание изображения
            <input
              aria-label="Описание изображения"
              value={data.alt}
              maxLength={500}
              placeholder="Что изображено на картинке"
              onChange={(e) => setData({ ...data, alt: e.target.value })}
            />
          </label>
          <label>
            Подпись под изображением
            <input
              aria-label="Подпись под изображением"
              value={data.caption}
              maxLength={500}
              placeholder="Необязательно"
              onChange={(e) => setData({ ...data, caption: e.target.value })}
            />
          </label>
          <fieldset className="image-options">
            <legend>Расположение</legend>
            {(
              [
                ["left", "◧", "Слева, текст справа"],
                ["right", "◨", "Справа, текст слева"],
                ["center", "▣", "По центру"],
                ["block", "▤", "Отдельным блоком"],
              ] as const
            ).map(([layout, icon, title]) => (
              <button
                type="button"
                key={layout}
                title={title}
                aria-label={title}
                aria-pressed={data.layout === layout}
                onClick={() =>
                  setData({
                    ...data,
                    layout,
                    size:
                      data.size === "full" &&
                      (layout === "left" || layout === "right")
                        ? "large"
                        : data.size,
                  })
                }
              >
                <span aria-hidden="true">{icon}</span>
                <span>{title}</span>
              </button>
            ))}
          </fieldset>
          <fieldset className="image-options image-size-options">
            <legend>Размер</legend>
            {(
              [
                ["small", "Маленькое"],
                ["medium", "Среднее"],
                ["large", "Крупное"],
                ["full", "Во всю ширину"],
              ] as const
            ).map(([size, title]) => (
              <button
                type="button"
                key={size}
                aria-pressed={data.size === size}
                onClick={() =>
                  setData({
                    ...data,
                    size,
                    layout:
                      size === "full" &&
                      (data.layout === "left" || data.layout === "right")
                        ? "block"
                        : data.layout,
                  })
                }
              >
                {title}
              </button>
            ))}
          </fieldset>
        </div>
        <div>
          <strong className="image-preview-label">
            Как это будет выглядеть
          </strong>
          <div className="image-layout-preview prose">
            {preview ? (
              <ArticleImage
                key={preview}
                src={preview}
                alt={data.alt || "Предпросмотр изображения"}
                title={`fw-image:${data.layout}:${data.size}:${encodeURIComponent(data.caption)}`}
                interactive={false}
              />
            ) : (
              <span className="image-preview-empty">
                ▧<small>Добавьте ссылку на изображение</small>
              </span>
            )}
            <p>
              Пример текста рядом с иллюстрацией. При обтекании строки займут
              свободное место сбоку, а затем продолжатся под картинкой.
            </p>
            <p>
              Размер и расположение можно менять до вставки. На узком экране
              иллюстрация адаптируется к ширине страницы.
            </p>
          </div>
          <p className="field-help">
            Это учебный предпросмотр. Пример текста не добавляется в статью. В
            статье читатель сможет раскрыть изображение нажатием.
          </p>
        </div>
      </div>
      <p className="error" role="alert">
        {error ||
          (!valid.success && (data.url || data.alt)
            ? valid.error.issues[0].message
            : "")}
      </p>
      <div className="image-panel-actions">
        <button
          type="button"
          className="primary"
          disabled={!valid.success}
          onClick={() => {
            const result = articleImageSchema.safeParse(data);
            if (!result.success) {
              setError(result.error.issues[0].message);
              return;
            }
            onApply(
              result.data,
              target
                ? { start: target.start, end: target.end }
                : { start: selection.start, end: selection.start },
              Boolean(target),
            );
          }}
        >
          {target ? "Применить изменения" : "Вставить изображение"}
        </button>
        {target && (
          <button
            type="button"
            onClick={() => onRemove({ start: target.start, end: target.end })}
          >
            Убрать из текста
          </button>
        )}
        <button type="button" onClick={onClose}>
          Отмена
        </button>
      </div>
    </section>
  );
}
