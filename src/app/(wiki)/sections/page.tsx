import Link from "next/link";
import { visibleArticles } from "@/server/reading";
import { articleUrl } from "@/server/articles";
import { types } from "@/domain/content";
import { label } from "@/domain/i18n";
export default async function Sections() {
  const articles = await visibleArticles();
  return (
    <>
      <p className="eyebrow">Разделы энциклопедии</p>
      <h1>Типы материалов</h1>
      <Link href="/connections">Исследовать карту связей →</Link>
      <div className="type-index">
        {types.map((type) => {
          const items = articles.filter((a) => a.content.type === type);
          return (
            items.length > 0 && (
              <section key={type}>
                <h2>
                  <Link href={"/catalog?type=" + encodeURIComponent(type)}>
                    {label(type)} <small>{items.length}</small>
                  </Link>
                </h2>
                {items.slice(0, 4).map((a) => (
                  <Link key={a.id} href={articleUrl(a)}>
                    {a.content.title}
                  </Link>
                ))}
              </section>
            )
          );
        })}
      </div>
      {!articles.length && <p>Публикаций пока нет.</p>}
    </>
  );
}
