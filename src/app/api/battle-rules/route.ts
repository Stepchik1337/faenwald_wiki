import { assertOrigin, requireAccount } from "@/server/auth";
import { publishedRules, ruleDesk, writeRules } from "@/server/battle-rules";
import { apiError, boundedJson } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const version = new URL(req.url).searchParams.get("version");
    const result =
      version === "latest"
        ? await ruleDesk((await requireAccount()).id)
        : version === null
          ? await publishedRules()
          : (await ruleDesk((await requireAccount()).id, Number(version)))
              .draft;
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(req: Request) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    return Response.json(
      await writeRules(actor.id, await boundedJson(req, 64000)),
    );
  } catch (e) {
    return apiError(e);
  }
}
