import { assertOrigin, requireAccount } from "@/server/auth";
import { allows } from "@/domain/accounts";
import { apiError, boundedJson } from "@/server/http";
import { writeFeedback } from "@/server/wiki-feedback";
export async function POST(request: Request) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    await writeFeedback(
      await boundedJson(request, 20000),
      account.id,
      allows(account, "wiki.article.publish"),
    );
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
