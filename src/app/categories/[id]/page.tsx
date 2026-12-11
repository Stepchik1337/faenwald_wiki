import { allows } from "@/domain/accounts";
import { visibleArticles } from "@/server/reading";
import { label } from "@/domain/i18n";
import { categories, tags, articleUrl } from "@/server/articles";
import { actor, currentAccount } from "@/server/auth";
import { QuickArticleEditor } from "@/components/QuickArticleEditor";
import { CategoryTools } from "@/components/CategoryTools";
import { notFound } from "next/navigation";
import Link from "next/link";
export default async function Category({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cats = await categories();
  const c = cats.find((c) => c.id === id);
  if (!c) notFound();
  const all = await visibleArticles();
  const [editor, account] = await Promise.all([actor(), currentAccount()]);
  const canCreate = editor && allows(account, "wiki.article.create");
  const canTaxonomy = editor && allows(account, "wiki.taxonomy.manage");
  const entries = all.filter((a) => a.content.categoryId === id);
  return (
    <>
      <p className="eyebrow">КАТЕГОРИЯ · {label(c.space)}</p>
      <h1>{c.name}</h1>
      <p className="category-description">
        {entries.length
          ? `Статьи раздела «${c.name}». Откройте любую и продолжайте исследование мира.`
          : "В этом разделе пока нет опубликованных статей."}
      </p>
      {(canCreate || canTaxonomy) && editor && (
        <div className="category-actions" aria-label="Управление разделом">
          {canCreate && (
            <QuickArticleEditor
              categoryId={c.id}
              categoryName={c.name}
              space={c.space}
              role={editor.role}
              canPublish={allows(account, "wiki.article.publish")}
              targets={all.map((a) => ({
                id: a.public_id,
                title: a.content.title,
                description: a.content.description,
                url: articleUrl(a),
              }))}
              tags={await tags()}
            />
          )}
          {canTaxonomy && <CategoryTools category={c} categories={cats} />}
          <Link className="help-link" href="/admin/guide">
            ? Подсказки
          </Link>
        </div>
      )}
      {cats
        .filter((c) => c.parent_id === id)
        .map((c) => (
          <Link className="chip" href={"/categories/" + c.id} key={c.id}>
            {c.name}
          </Link>
        ))}
      {all
        .filter((a) => a.content.categoryId === id)
        .map((a) => (
          <Link className="article-row" href={articleUrl(a)} key={a.id}>
            {a.content.title}
            <small>{a.content.description}</small>
          </Link>
        ))}
    </>
  );
}
