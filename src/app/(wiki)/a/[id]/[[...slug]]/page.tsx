import { WikiFeedback } from "@/components/WikiFeedback";
import { feedbackFor } from "@/server/wiki-feedback";
import { articleDetail, linkArticle } from "@/server/article-index";
import { allows } from "@/domain/accounts";
import { actor, currentAccount } from "@/server/auth";
import { visibleArticles } from "@/server/reading";
import { label } from "@/domain/i18n";
import { TableOfContents } from "@/components/TableOfContents";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { categories, tags, articleUrl } from "@/server/articles";
import { outline } from "@/domain/rich-text";
import { wikiTokens } from "@/domain/content";
import { Markdown } from "@/components/Markdown";
import { ArticleActions } from "@/components/Controls";
import { ReaderExperience } from "@/components/ReaderExperience";
import { QuickArticleEditor } from "@/components/QuickArticleEditor";
export default async function ArticlePage({
  params,
}: {
  params: Promise<{ id: string; slug?: string[] }>;
}) {
  const { id, slug } = await params;
  const [all, cats, ts, detail] = await Promise.all([
    visibleArticles(),
    categories(),
    tags(),
    actor().then((reader) => articleDetail(id, reader)),
  ]);
  const [editor, account] = await Promise.all([actor(), currentAccount()]);
  const moderator = allows(account, "wiki.article.publish");
  const canEdit = allows(account, "wiki.article.edit");
  const canCreate = allows(account, "wiki.article.create");
  const a = linkArticle(all, id, detail);
  if (!a) notFound();
  let requestedSlug: string | undefined;
  try {
    requestedSlug = slug
      ? slug.map((segment) => decodeURIComponent(segment)).join("/")
      : undefined;
  } catch {
    notFound();
  }
  if (requestedSlug !== a.content.slug) redirect(articleUrl(a));
  const c = a.content,
    category = cats.find((x) => x.id === c.categoryId);
  const facts = Object.entries(c.metadata).filter(
    ([k, v]) =>
      !["atlas", "subtype", "bibliography"].includes(k) &&
      v !== "" &&
      (!Array.isArray(v) || v.length > 0),
  );
  const headings = outline(c.markdown);
  const { backlinks } = a;
  const linked = new Set(wikiTokens(c.markdown).map((token) => token.target));
  const related = all.filter((b) =>
    c.relations.some((r) => r.target === b.public_id),
  );
  const targets = all.map((b) => ({
    id: b.public_id,
    title: b.content.title,
    description: b.content.description,
    url: articleUrl(b),
  }));
  const parents = [];
  let current = category;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parents.unshift(current);
    current = cats.find((x) => x.id === current!.parent_id);
  }
  return (
    <div className="article-layout">
      <article className="wiki-article">
        <ReaderExperience
          headings={headings}
          category={
            category ? { id: category.id, name: category.name } : undefined
          }
          words={c.markdown.split(/\s+/).length}
          canEdit={Boolean(editor && canEdit)}
        />
        <nav className="breadcrumbs">
          <Link href="/">Главная</Link> /{" "}
          <Link href={"/catalog?space=" + c.space}>{label(c.space)}</Link>
          {parents.map((p) => (
            <span key={p.id}>
              {" "}
              / <Link href={"/categories/" + p.id}>{p.name}</Link>
            </span>
          ))}
        </nav>
        <p className="eyebrow work-only">{a.public_id}</p>
        <Link
          className="article-type"
          href={"/catalog?type=" + encodeURIComponent(c.type)}
        >
          {label(c.type)}
        </Link>
        {typeof c.metadata.subtype === "string" && (
          <Link
            className="article-type"
            href={
              "/catalog?type=" +
              encodeURIComponent(c.type) +
              "&subtype=" +
              encodeURIComponent(c.metadata.subtype)
            }
          >
            {" "}
            · {c.metadata.subtype}
          </Link>
        )}
        <h1>{c.title}</h1>
        <p className="lead">{c.description}</p>
        <div className="badges work-only">
          {[c.canonicity, c.knowledge, c.source].map((s) => (
            <span className="chip" key={s}>
              {label(s)}
            </span>
          ))}
        </div>
        {c.demo && (
          <p className="notice">
            Демонстрационный материал. Не является утверждённым каноном.
          </p>
        )}
        <div>
          {ts
            .filter((t) => c.tagIds.includes(t.id))
            .map((t) => (
              <Link className="chip" key={t.id} href={"/tags/" + t.id}>
                #{t.name}
              </Link>
            ))}
        </div>
        <ArticleActions id={id} title={c.title} />
        {editor && (canEdit || canCreate) && (
          <div className="article-context-actions">
            {canEdit && (
              <QuickArticleEditor
                articleId={a.id}
                categoryName={category?.name}
                role={editor.role}
                canPublish={allows(account, "wiki.article.publish")}
                targets={targets}
                tags={ts}
              />
            )}
            {canCreate && category && (
              <QuickArticleEditor
                categoryId={category.id}
                categoryName={category.name}
                space={c.space}
                role={editor.role}
                canPublish={allows(account, "wiki.article.publish")}
                targets={targets}
                tags={ts}
                trigger="＋ Статья в этом разделе"
              />
            )}
          </div>
        )}
        {c.cover && (
          <img
            className="cover"
            src={c.cover}
            alt={"Иллюстрация к статье " + c.title}
          />
        )}
        {c.aliases.length > 0 && <p>Другие названия: {c.aliases.join(", ")}</p>}
        {(facts.length > 0 || !!c.metadata.atlas) && (
          <section className="infobox">
            <h2>Информационная карточка</h2>
            <dl>
              {facts.map(([k, v]) => (
                <div key={k}>
                  <dt>{label(k)}</dt>
                  <dd>{renderValue(v, targets)}</dd>
                </div>
              ))}
            </dl>
            {!!c.metadata.atlas && (
              <Link href={"/map?focus=" + id}>Показать на карте →</Link>
            )}
          </section>
        )}
        <Markdown
          source={c.markdown}
          headings={headings}
          targets={targets.filter(
            (t) => linked.has(t.id) || linked.has(t.title),
          )}
        />
        {typeof c.metadata.bibliography === "string" &&
          c.metadata.bibliography && (
            <section>
              <h2>Источники и литература</h2>
              <p style={{ whiteSpace: "pre-wrap" }}>
                {c.metadata.bibliography}
              </p>
            </section>
          )}
        <Link
          className="network-link"
          prefetch={false}
          href={"/connections?focus=" + id}
        >
          Карта связей →
        </Link>
        <section className={c.relations.length ? undefined : "work-only"}>
          <h2>Связанные объекты</h2>
          {c.relations.map((r, i) => (
            <p key={i}>
              {label(r.type)}:{" "}
              <Link href={targets.find((t) => t.id === r.target)?.url || "#"}>
                {targets.find((t) => t.id === r.target)?.title}
              </Link>
              {r.starts && ` · ${r.starts}`}
              {r.ends && ` — ${r.ends}`}
            </p>
          ))}
        </section>
        <section className={backlinks.length ? undefined : "work-only"}>
          <h2>Обратные ссылки · {backlinks.length}</h2>
          {backlinks.length ? (
            backlinks.map((b) => (
              <div key={b.id} className="backlink">
                <Link href={articleUrl(b)}>{b.content.title}</Link>
                <small>
                  {cats.find((c) => c.id === b.content.categoryId)?.name}
                </small>
                <p>{b.label} </p>
              </div>
            ))
          ) : (
            <p>Пока нет входящих ссылок.</p>
          )}
        </section>
        <p className="muted work-only">
          Редакция {a.revision} · Опубликовано{" "}
          {new Date(a.published_at!).toLocaleDateString("ru-RU")}
        </p>
        {a.access === "Public" && (
          <WikiFeedback
            key={id + "-" + a.revision}
            items={await feedbackFor(
              id,
              a.revision,
              account?.id ?? null,
              moderator,
            )}
            article={id}
            revision={a.revision}
            moderator={moderator}
            signedIn={!!account}
          />
        )}
      </article>
      <aside className="toc">
        <details open>
          <summary>На этой странице</summary>
          <TableOfContents headings={headings} />
        </details>
        {related.length > 0 && <h3>Связанные статьи</h3>}
        {related.map((b) => (
          <Link key={b.id} href={articleUrl(b)}>
            {b.content.title}
          </Link>
        ))}
      </aside>
    </div>
  );
}
function renderValue(
  v: unknown,
  targets: { id: string; url: string; title: string }[],
): React.ReactNode {
  if (Array.isArray(v))
    return v.map((x, i) => (
      <span key={i}>
        {i > 0 ? ", " : ""}
        {renderValue(x, targets)}
      </span>
    ));
  const t = targets.find((t) => t.id === v);
  return t ? <Link href={t.url}>{t.title}</Link> : String(v ?? "—");
}
