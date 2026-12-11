import { z } from "zod";
import { assertOrigin, requireAccount } from "@/server/auth";
import { recordReportReview } from "@/server/administration";
import { apiError, boundedJson } from "@/server/http";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    const id = z.uuid().parse((await params).id);
    return Response.json(
      await recordReportReview(actor.id, id, await boundedJson(request, 12000)),
      {
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (error) {
    return apiError(error);
  }
}
