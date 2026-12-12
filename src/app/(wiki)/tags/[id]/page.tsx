import { visibleArticles } from "@/server/reading";
import { tags, articleUrl } from "@/server/articles";
import { notFound } from "next/navigation";
import Link from "next/link";
export default async function Tag({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = (await tags()).find((t) => t.id === id);
  if (!t) notFound();
  const all = await visibleArticles();
  return (
    <>
      <p className="eyebrow">ТЕГ</p>
      <h1>#{t.name}</h1>
      {all
        .filter((a) => a.content.tagIds.includes(id))
        .map((a) => (
          <Link className="article-row" href={articleUrl(a)} key={a.id}>
            {a.content.title}
            <small>{a.content.description}</small>
          </Link>
        ))}
    </>
  );
}
