import Link from "next/link";
import { visibleArticles } from "@/server/reading";
import { articleUrl } from "@/server/articles";
import { label } from "@/domain/i18n";
export default async function Recent() {
  const articles = [...(await visibleArticles())].sort((a, b) =>
    String(b.published_at).localeCompare(String(a.published_at)),
  );
  return (
    <>
      <p className="eyebrow">Энциклопедия</p>
      <h1>Недавние публикации</h1>
      {articles.slice(0, 50).map((a) => (
        <Link className="article-row" key={a.id} href={articleUrl(a)}>
          <small>
            {new Date(a.published_at!).toLocaleDateString("ru-RU")} ·{" "}
            {label(a.content.type)}
          </small>
          <strong>{a.content.title}</strong>
          {a.content.description}
        </Link>
      ))}
      {!articles.length && <p>Публикаций пока нет.</p>}
      <Link href="/catalog">Все статьи →</Link>
    </>
  );
}
