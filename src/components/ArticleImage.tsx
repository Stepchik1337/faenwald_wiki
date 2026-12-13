"use client";
import { useEffect, useState } from "react";
import { imageOptions, embedded, imageSource } from "@/domain/article-images";
import { Dialog } from "./Dialog";
export function ArticleImage({
  src,
  alt = "",
  title,
  interactive = true,
}: {
  src?: string;
  alt?: string;
  title?: string;
  interactive?: boolean;
}) {
  const [broken, setBroken] = useState(false),
    [zoom, setZoom] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const options = imageOptions(title);
  if (!src)
    return (
      <span className="image-unavailable">
        {alt || "Изображение недоступно"}
      </span>
    );
  const img = (
    <img
      key={src}
      src={embedded(src) ? imageSource(src) : src}
      alt={alt}
      loading={interactive ? "lazy" : "eager"}
      onLoad={() => setBroken(false)}
      onError={() => setBroken(true)}
    />
  );
  return (
    <span
      className={`article-image image-${options.layout} image-${options.size}`}
    >
      {broken ? (
        <span className="image-unavailable">
          Не удалось загрузить изображение. {alt}
        </span>
      ) : interactive ? (
        <button
          type="button"
          className="article-image-zoom"
          aria-label={"Открыть изображение: " + alt}
          onClick={() => setZoom(true)}
        >
          {img}
          <span className="image-zoom-hint" aria-hidden="true">
            ⤢
          </span>
        </button>
      ) : (
        img
      )}
      {options.caption && (
        <span className="article-image-caption">{options.caption}</span>
      )}
      {zoom && (
        <Dialog
          wide
          title={alt || "Изображение"}
          onClose={() => setZoom(false)}
        >
          <img
            className="zoomed-article-image"
            src={embedded(src) ? imageSource(src) : src}
            alt={alt}
          />
          {options.caption && <p>{options.caption}</p>}
        </Dialog>
      )}
    </span>
  );
}
