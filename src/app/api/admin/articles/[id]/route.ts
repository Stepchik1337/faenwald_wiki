import { requirePermission } from "@/server/accounts";
import { requireActor, requireAccount } from "@/server/auth";
import { db, rows, sql } from "@/server/db";
import type { Article } from "@/domain/content";
import { z } from "zod";
import { apiError } from "@/server/http";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireActor();
    requirePermission(await requireAccount(), "wiki.article.edit");
    const { id } = await params;
    if (!z.uuid().safeParse(id).success)
      return Response.json({ error: "Статья не найдена" }, { status: 404 });
    const [a] = await rows<Article>(
      db,
      sql`SELECT * FROM articles WHERE id=${id}`,
    );
    if (
      !a ||
      (actor.role !== "Administrator" &&
        (a.access === "Administrator only" ||
          a.draft.access === "Administrator only"))
    )
      return Response.json({ error: "Статья не найдена" }, { status: 404 });
    return Response.json(a, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return apiError(e);
  }
}
