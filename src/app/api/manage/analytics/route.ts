import { assertOrigin, requireAccount } from "@/server/auth";
import { updateMetricVisibility } from "@/server/world-analytics";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    return Response.json(
      await updateMetricVisibility(actor.id, await boundedJson(request, 4096)),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
