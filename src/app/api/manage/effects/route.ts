import { assertOrigin, requireAccount } from "@/server/auth";
import { changeEffect } from "@/server/game-effects";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    const result = await changeEffect(actor.id, await boundedJson(request));
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
