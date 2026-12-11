import { z } from "zod";
import { stateDetails } from "@/domain/game-states";
import { assertOrigin, requireAccount } from "@/server/auth";
import {
  editState,
  manageMembership,
  setStateStatus,
} from "@/server/game-states";
import { apiError, boundedJson } from "@/server/http";

const payloadSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("edit"), state: stateDetails }),
  z.strictObject({
    action: z.literal("status"),
    status: z.enum(["ACTIVE", "ARCHIVED"]),
  }),
  z.strictObject({
    action: z.enum(["transfer", "grant", "revoke"]),
    handle: z.string().trim().min(1).max(254).toLowerCase(),
  }),
]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const id = z.uuid().parse((await params).id);
    const payload = payloadSchema.parse(await boundedJson(request, 8192));
    if (payload.action === "edit")
      await editState(account.id, id, payload.state);
    else if (payload.action === "status")
      await setStateStatus(account.id, id, payload.status);
    else await manageMembership(account.id, id, payload.handle, payload.action);
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
