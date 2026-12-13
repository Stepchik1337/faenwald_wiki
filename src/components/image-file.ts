// Re-encode raster pixels only. Never persist arbitrary files or user-supplied data URLs.
export async function compressImage(file: File, budget: number) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Нужен JPEG, PNG или WebP до 12 МБ.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Сжатие недоступно в браузере.");
    for (let size = 1280; size >= 150; size *= 0.76) {
      const ratio = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.65]) {
        const data = canvas.toDataURL("image/webp", quality);
        if (!data.startsWith("data:image/webp;base64,"))
          throw Error("Браузер не поддерживает WebP.");
        const url = "#fw-webp-" + data.split(",")[1];
        if (url.length <= Math.min(64000, budget)) return url;
      }
    }
    throw Error(
      "Недостаточно места в документе. Используйте ссылку или уменьшите размер файла.",
    );
  } finally {
    bitmap.close();
  }
}
