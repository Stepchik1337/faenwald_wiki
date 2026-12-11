import { ZodError } from "zod";
export function apiError(error: unknown) {
  if (error instanceof ZodError)
    return Response.json(
      {
        error: error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      },
      { status: 400 },
    );
  const message = error instanceof Error ? error.message : "Ошибка сервера";
  const failure = error as { code?: string; cause?: { code?: string } } | null;
  const code = failure?.cause?.code ?? failure?.code;
  if (/^SQLITE_(BUSY|LOCKED)(_|$)/.test(code ?? ""))
    return Response.json(
      { error: "Конфликт редакций. Повторите после обновления страницы." },
      { status: 409 },
    );
  if (message.startsWith("Failed query:"))
    return Response.json(
      { error: "Операция не выполнена. Проверьте ограничения данных." },
      { status: 409 },
    );
  return Response.json(
    { error: message },
    {
      status:
        message.includes("Доступ") || message.includes("источник")
          ? 403
          : message.includes("Конфликт")
            ? 409
            : message.includes("большой")
              ? 413
              : 400,
    },
  );
}
export async function boundedJson(
  request: Request,
  limit = 300000,
): Promise<unknown> {
  if (Number(request.headers.get("content-length") || 0) > limit)
    throw new Error("Слишком большой запрос");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Отсутствует тело запроса");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error("Слишком большой запрос");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(bytes);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(merged));
}
