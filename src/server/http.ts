import { ZodError } from "zod";

export class RequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function failureResponse(
  status: number,
  error: string,
  fields?: Record<string, string>,
) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (status === 429) headers.set("Retry-After", "900");
  return Response.json(
    { error, ...(fields && { fields }) },
    { status, headers },
  );
}

export function apiError(error: unknown, includeFieldErrors = false) {
  if (error instanceof RequestError)
    return failureResponse(error.status, error.message);
  if (error instanceof ZodError)
    return failureResponse(
      400,
      error.issues
        .map((issue) => {
          const path = issue.path.join(".");
          return path ? `${path}: ${issue.message}` : issue.message;
        })
        .join("; "),
      includeFieldErrors
        ? Object.fromEntries(
            error.issues
              .filter(({ path }) => path.length === 1)
              .map(({ path, message }) => [String(path[0]), message]),
          )
        : undefined,
    );
  const failure = error as { code?: string; cause?: { code?: string } } | null;
  const code = failure?.cause?.code ?? failure?.code;
  if (typeof code === "string" && /^SQLITE_(BUSY|LOCKED)(_|$)/.test(code))
    return failureResponse(
      409,
      "Конфликт редакций. Повторите после обновления страницы.",
    );
  if (typeof code === "string" && /^SQLITE_CONSTRAINT(_|$)/.test(code))
    return failureResponse(
      409,
      "Операция не выполнена. Проверьте ограничения данных.",
    );
  return failureResponse(
    500,
    "Сервис временно недоступен. Повторите попытку позже.",
  );
}

export async function boundedJson(
  request: Request,
  limit = 300000,
): Promise<unknown> {
  if (Number(request.headers.get("content-length") || 0) > limit)
    throw new RequestError(413, "Слишком большой запрос");
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "Отсутствует тело запроса");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel().catch(() => undefined);
        throw new RequestError(413, "Слишком большой запрос");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(merged));
  } catch {
    throw new RequestError(400, "Некорректный формат запроса.");
  }
}
