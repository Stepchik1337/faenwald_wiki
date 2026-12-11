import { z } from "zod";
import { assertOrigin, requireAccount } from "@/server/auth";
import { changeReport } from "@/server/game-reports";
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
