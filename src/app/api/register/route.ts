import { assertOrigin } from "@/server/auth";
import { registerAccount, requestAddress } from "@/server/accounts";
import { apiError, boundedJson } from "@/server/http";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    await registerAccount(
      await boundedJson(request, 4096),
      requestAddress(request.headers),
    );
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
