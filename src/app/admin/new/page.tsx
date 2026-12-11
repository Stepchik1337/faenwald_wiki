import { allows } from "@/domain/accounts";
import { editorLinkTargets } from "@/server/reading";
import { categories, tags } from "@/server/articles";
import { Editor } from "@/components/Editor";
import { requirePageActor, currentAccount } from "@/server/auth";
import { emptyContent } from "@/domain/default-content";
import { notFound } from "next/navigation";
export default async function NewArticle({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const [actor, account] = await Promise.all([
    requirePageActor(),
    currentAccount(),
  ]);
  if (!allows(account, "wiki.article.create")) notFound();
  const { category } = await searchParams;
  const cats = await categories();
  const selected = category ? cats.find((c) => c.id === category) : null;
  if (category && !selected) notFound();
  return (
    <>
      <h1>Новая статья</h1>
      {selected && <p>Раздел «{selected.name}» уже выбран.</p>}
      <Editor
        initialTargets={await editorLinkTargets()}
        initialContent={emptyContent(selected?.space, selected?.id || null)}
        categories={cats}
        tags={await tags()}
        role={actor.role}
        canPublish={allows(account, "wiki.article.publish")}
        canArchive={allows(account, "wiki.article.archive")}
      />
    </>
  );
}
