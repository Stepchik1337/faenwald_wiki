import { z } from "zod";
import { assertOrigin, requireAccount } from "@/server/auth";
import { apiError, boundedJson } from "@/server/http";
import { inbox } from "@/server/notifications";
async function handle(request: Request) {
  try {
    const actor = await requireAccount();
    let mark;
    if (request.method === "POST") {
      await assertOrigin();
      mark = z
        .strictObject({
          mark: z.union([z.literal("all"), z.number().int().positive()]),
        })
        .parse(await boundedJson(request, 256)).mark;
    }
    const p = new URL(request.url).searchParams;
    return Response.json(
      await inbox(
        actor.id,
        {
          kind: p.get("kind") || undefined,
          state: p.get("state") || undefined,
          unread: p.has("unread"),
          quick: p.has("quick"),
          page: z.coerce
            .number()
            .int()
            .min(1)
            .max(1000000)
            .parse(p.get("page") || 1),
        },
        mark,
      ),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}
export { handle as GET, handle as POST };
