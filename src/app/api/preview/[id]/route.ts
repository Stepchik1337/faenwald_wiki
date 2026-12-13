import { previewById } from "@/server/article-index";
import { actor } from "@/server/auth";

export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const a = await previewById(id, await actor());
  if (!a) return Response.json({ error: "Не найдено" }, { status: 404 });
  return Response.json(a, { headers: { "Cache-Control": "no-store" } });
}
