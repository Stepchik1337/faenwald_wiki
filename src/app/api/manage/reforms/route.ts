import { assertOrigin, requireAccount } from "@/server/auth";
import { apiError, boundedJson } from "@/server/http";
import { changeReformSettings } from "@/server/reforms";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    const result = await changeReformSettings(
      actor.id,
      await boundedJson(request),
    );
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
