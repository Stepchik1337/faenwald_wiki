import { requireActor, assertOrigin } from "@/server/auth";
import {
  saveCategory,
  deleteCategory,
  saveTag,
  mergeTag,
} from "@/server/taxonomy";
import { z } from "zod";
import { boundedJson, apiError } from "@/server/http";
export async function POST(r: Request) {
  try {
    await assertOrigin();
    const actor = await requireActor(true);
    const p = z
      .object({
        action: z.enum(["category", "deleteCategory", "tag", "mergeTag"]),
        id: z.string().optional(),
        name: z.string().max(100).optional(),
        space: z.string().optional(),
        parentId: z.string().nullable().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      })
      .parse(await boundedJson(r, 10000));
    if (p.action === "category") await saveCategory(p, actor.id);
    else if (p.action === "deleteCategory")
      await deleteCategory(p.id || "", actor.id);
    else if (p.action === "tag") await saveTag(p.name || "", p.id, actor.id);
    else await mergeTag(p.from || "", p.to || "", actor.id);
    return Response.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
