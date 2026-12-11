import { z } from "zod";
import { permissions, roleKey } from "@/domain/accounts";
import { assertOrigin, requireAccount } from "@/server/auth";
import {
  auditUsers,
  changeRole,
  saveRolePolicy,
  changeUserPermission,
  manageRole,
  roleDetailsSchema,
  setSuspended,
} from "@/server/game-admin";
import { apiError, boundedJson } from "@/server/http";

const schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("role"),
    userId: z.uuid(),
    role: roleKey,
    grant: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("role-policy"),
    role: roleKey,
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    permissions: z.array(z.enum(permissions)).max(permissions.length),
  }),
  z.strictObject({
    kind: z.literal("direct"),
    userId: z.uuid(),
    permission: z.enum(permissions),
    grant: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("suspend"),
    userId: z.uuid(),
    suspended: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("role-create"),
    details: roleDetailsSchema,
  }),
  z.strictObject({
    kind: z.literal("role-edit"),
    role: roleKey,
    details: roleDetailsSchema,
  }),
  z.strictObject({ kind: z.literal("role-delete"), role: roleKey }),
]);
export async function GET(request: Request) {
  try {
    const actor = await requireAccount();
    const search =
      new URL(request.url).searchParams
        .get("audit-user")
        ?.trim()
        .toLowerCase()
        .slice(0, 32) ?? "";
    return Response.json(await auditUsers(actor, search), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const data = schema.parse(await boundedJson(request, 4096));
    switch (data.kind) {
      case "role":
        await changeRole(account.id, data.userId, data.role, data.grant);
        break;
      case "role-policy":
        await saveRolePolicy(
          account.id,
          data.role,
          data.revision,
          data.permissions,
        );
        break;
      case "direct":
        await changeUserPermission(
          account.id,
          data.userId,
          data.permission,
          data.grant,
        );
        break;
      case "suspend":
        await setSuspended(account.id, data.userId, data.suspended);
        break;
      case "role-create":
        await manageRole(account.id, "create", undefined, data.details);
        break;
      case "role-edit":
        await manageRole(account.id, "edit", data.role, data.details);
        break;
      case "role-delete":
        await manageRole(account.id, "delete", data.role);
        break;
    }
    return Response.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
