import { assertOrigin, requireAccount } from "@/server/auth";
import { manageTurns } from "@/server/game-turns";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    await manageTurns(account.id, await boundedJson(request, 4096));
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
