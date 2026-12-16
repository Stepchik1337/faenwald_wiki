import { assertOrigin, requireAccount } from "@/server/auth";
import { changeOrder } from "@/server/game-orders";
import { apiError, boundedJson } from "@/server/http";

export async function POST(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ id: string; orderId: string }>;
  },
) {
  try {
    await assertOrigin();
    const actor = await requireAccount();
    const { id, orderId } = await params;
    const updated = await changeOrder(
      actor.id,
      id,
      orderId,
      await boundedJson(request, 1024 * 1024),
    );
    return Response.json(updated, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
