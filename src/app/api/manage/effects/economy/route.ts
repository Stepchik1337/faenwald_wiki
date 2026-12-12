import { assertOrigin, requireAccount } from "@/server/auth";
import { saveModifierRule } from "@/server/economy-modifiers";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    return Response.json(
      await saveModifierRule(actor.id, await boundedJson(request, 4096)),
    );
  } catch (error) {
    return apiError(error);
  }
}
