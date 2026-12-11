import { expect, it } from "vitest";
import { z } from "zod";
import { apiError, boundedJson, RequestError } from "../src/server/http";

it("keeps database and transport errors out of uncached API responses", async () => {
  const internal = new Error("transport failed for a private database");
  const response = apiError(internal);
  expect(response.status).toBe(500);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({
    error: "Сервис временно недоступен. Повторите попытку позже.",
  });
  const contention = apiError(
    new Error("driver detail", { cause: { code: "SQLITE_BUSY" } }),
  );
  expect(contention.status).toBe(409);
  expect(await contention.text()).not.toContain("driver detail");
});

it("preserves expected status codes and handles malformed requests", async () => {
  const denied = apiError(new RequestError(403, "Доступ запрещён"));
  expect(denied.status).toBe(403);
  expect(await denied.json()).toEqual({ error: "Доступ запрещён" });
  expect(
    apiError(new RequestError(429, "Повторите позже")).headers.get(
      "retry-after",
    ),
  ).toBe("900");
  const check = z.object({ id: z.uuid() }).safeParse({ id: "invalid" });
  expect(apiError(check.error).status).toBe(400);
  const request = (body: string) =>
    new Request("https://example.test", { method: "POST", body });
  await expect(boundedJson(request("{"))).rejects.toMatchObject({
    status: 400,
  });
  await expect(boundedJson(request("1234"), 3)).rejects.toMatchObject({
    status: 413,
  });
});
