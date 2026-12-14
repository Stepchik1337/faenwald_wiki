import { assertOrigin, requireAccount } from "@/server/auth";
import { apiError, boundedJson } from "@/server/http";
import { catalog, writeCatalog } from "@/server/battle-catalog";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const id = q.get("scope") === "public" ? null : (await requireAccount()).id;
    return Response.json(await catalog(id, q), {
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
      await writeCatalog(actor.id, await boundedJson(req, 128000)),
    );
  } catch (e) {
    return apiError(e);
  }
}
