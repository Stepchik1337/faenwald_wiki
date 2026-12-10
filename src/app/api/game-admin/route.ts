import { z } from "zod";
import { permissions, roles } from "@/domain/accounts";
import { assertOrigin, requireAccount } from "@/server/auth";
import { changeRole, changeRolePolicy } from "@/server/game-admin";
import { apiError, boundedJson } from "@/server/http";

const schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("role"),
    userId: z.uuid(),
    role: z.enum(roles),
    grant: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("permission"),
    role: z.enum(roles),
    permission: z.enum(permissions),
    grant: z.boolean(),
  }),
]);
export async function PATCH(request: Request) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const data = schema.parse(await boundedJson(request, 4096));
    if (data.kind === "role")
      await changeRole(account.id, data.userId, data.role, data.grant);
    else
      await changeRolePolicy(
        account.id,
        data.role,
        data.permission,
        data.grant,
      );
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
