import { z } from "zod";
import { assertOrigin, requireAccount } from "@/server/auth";
import { changeReport, readReport } from "@/server/game-reports";
import { apiError, boundedJson } from "@/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const id = z.uuid().parse((await context.params).id);
    const report = await changeReport(
      account.id,
      id,
      await boundedJson(request, 180000),
    );
    return Response.json(report, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireAccount();
    const id = z.uuid().parse((await context.params).id);
    const turnId = z
      .uuid()
      .parse(new URL(request.url).searchParams.get("turn"));
    const data = await readReport(actor.id, id, turnId);
    if (!data) return new Response(null, { status: 404 });
    return Response.json(data.modifiers, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
