import { assertOrigin, requireAccount } from "@/server/auth";
import { createState } from "@/server/game-states";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const id = await createState(account.id, await boundedJson(request, 8192));
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return apiError(error, true);
  }
}
