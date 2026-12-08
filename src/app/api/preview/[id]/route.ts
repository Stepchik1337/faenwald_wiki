import { visibleArticles } from "@/server/reading";

export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const a = (await visibleArticles()).find((a) => a.public_id === id);
  if (!a) return Response.json({ error: "Не найдено" }, { status: 404 });
  return Response.json(
    {
      id: a.public_id,
      title: a.content.title,
      description: a.content.description,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
