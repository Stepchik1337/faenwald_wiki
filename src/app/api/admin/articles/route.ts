import { allows } from "@/domain/accounts";
import { requirePermission } from "@/server/accounts";
import { requireActor, requireAccount, assertOrigin } from "@/server/auth";
import { saveArticle, changeStatus, restoreRevision } from "@/server/articles";
import { z } from "zod";
import { boundedJson, apiError, RequestError } from "@/server/http";
export async function POST(r: Request) {
  try {
    await assertOrigin();
    const actor = await requireActor();
    const payload = z
      .object({
        action: z.enum(["save", "publish", "Draft", "Archived", "restore"]),
        id: z.uuid().optional(),
        version: z.number().int().positive().optional(),
        number: z.number().int().nonnegative().optional(),
        content: z.unknown().optional(),
        comment: z.string().max(1000).optional(),
      })
      .parse(await boundedJson(r));
    const account = await requireAccount();
    requirePermission(
      account,
      payload.action === "Archived"
        ? "wiki.article.archive"
        : payload.id
          ? "wiki.article.edit"
          : "wiki.article.create",
    );
    if (
      payload.action === "publish" ||
      payload.action === "Draft" ||
      payload.action === "restore"
    )
      requirePermission(account, "wiki.article.publish");
    const administrative = allows(account, "audit.read");
    if (payload.action === "Draft" || payload.action === "Archived") {
      if (!payload.id || !payload.version)
        throw new RequestError(400, "Нужны ID и версия");
      return Response.json(
        await changeStatus(
          payload.id,
          payload.action,
          payload.version,
          actor,
          administrative,
        ),
      );
    }
    if (payload.action === "restore") {
      if (!payload.id || !payload.version || payload.number === undefined)
        throw new RequestError(400, "Нужны ID и редакция");
      return Response.json(
        await restoreRevision(
          payload.id,
          payload.number,
          payload.version,
          actor,
          administrative,
        ),
      );
    }
    return Response.json(
      await saveArticle(payload.content, actor, {
        id: payload.id,
        version: payload.version,
        publish: payload.action === "publish",
        comment: payload.comment,
        administrative,
      }),
    );
  } catch (e) {
    return apiError(e);
  }
}
