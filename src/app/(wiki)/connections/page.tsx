import Link from "next/link";
import { notFound } from "next/navigation";
import { actor } from "@/server/auth";
import { visibleArticles } from "@/server/reading";
import { articleUrl } from "@/server/articles";

import { label } from "@/domain/i18n";
import { articleConnections, articleDetail, linkArticle } from "@/server/article-index";

export default async function Connections({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string; family?: string }>;
}) {
  const { focus, family } = await searchParams;
  const [index, reader] = await Promise.all([visibleArticles(), actor()]);
  const id = focus ?? index[0]?.public_id;
  if (!id) return <h1>Пока нет доступных статей</h1>;
  if (typeof id !== "string" || !index.some((a) => a.public_id === id))
    notFound();
  const node = linkArticle(index, id, await articleDetail(id, reader));
  if (!node) notFound();
  const { before, after, articles } = await articleConnections(
    index,
    node,
    reader,
    family === "1",
  );
  const url = (target: string, kin = family === "1") =>
    "/connections?focus=" +
    encodeURIComponent(target) +
    (kin ? "&family=1" : "");
  function column(items: typeof before, title: string) {
    return (
      <section>
        <h2>{title}</h2>
        {!items.size && <p className="muted">Нет связей</p>}
        {Array.from(items, ([target, kinds]) => (
          <Link
            className="article-row"
            key={target}
            href={url(target)}
            prefetch={false}
          >
            <small>{Array.from(kinds).join(" · ")}</small>
            {articles.get(target)!.content.title}
          </Link>
        ))}
      </section>
    );
  }
  return (
    <>
      <p className="eyebrow">Навигация по объектам</p>
      <h1>Карта связей</h1>
      <form className="filters" action="/connections">
        <label>
          Центр карты
          <select name="focus" defaultValue={id}>
            {index.map((a) => (
              <option key={a.id} value={a.public_id}>
                {a.content.title}
              </option>
            ))}
          </select>
        </label>
        {family === "1" && <input type="hidden" name="family" value="1" />}
        <button className="primary">Показать</button>
      </form>
      <nav className="wiki-tabs" aria-label="Виды связей">
        <Link
          href={url(id, false)}
          aria-current={family !== "1" ? "page" : undefined}
        >
          Все связи
        </Link>
        <Link
          href={url(id, true)}
          aria-current={family === "1" ? "page" : undefined}
        >
          Родство и династии
        </Link>
      </nav>
      <div className="wiki-network">
        {column(before, "Входящие →")}
        <section>
          <small>{label(node.content.type)}</small>
          <h2>{node.content.title}</h2>
          <p>{node.content.description}</p>
          <Link href={articleUrl(node)}>Читать статью →</Link>
        </section>
        {column(after, "→ Исходящие")}
      </div>
    </>
  );
}
