import Link from "next/link";
import { actor } from "@/server/auth";
import { accessibleArticles, articleUrl } from "@/server/articles";
import { visibleArticles } from "@/server/reading";
import { label } from "@/domain/i18n";

export default async function Chronicle({
  searchParams,
}: {
  searchParams: Promise<{ canon?: string }>;
}) {
  const canon = (await searchParams).canon === "1";
  const ids = (await visibleArticles())
    .filter((a) => ["Historical event", "War"].includes(a.content.type))
    .map((a) => a.public_id);
  const articles = ids.length
    ? await accessibleArticles(undefined, await actor(), ids)
    : [];
  const events = articles.filter(
    (a) => !canon || a.content.canonicity === "Canon",
  );
  const key = (value: unknown) => String(value ?? "").trim() || "Без даты";
  const order = new Intl.Collator("ru", { numeric: true });
  events.sort((a, b) => {
    const x = key(a.content.metadata.start),
      y = key(b.content.metadata.start);
    return x === y
      ? 0
      : x === "Без даты"
        ? 1
        : y === "Без даты"
          ? -1
          : order.compare(x, y);
  });
  return (
    <>
      <p className="eyebrow">История мира</p>
      <h1>Хронология</h1>
      <nav className="wiki-tabs" aria-label="Достоверность">
        <Link aria-current={!canon ? "page" : undefined} href="/chronicle">
          Все события
        </Link>
        <Link
          aria-current={canon ? "page" : undefined}
          href="/chronicle?canon=1"
        >
          Только канон
        </Link>
      </nav>
      {!events.length && <p>Нет доступных событий и войн для этой выборки.</p>}
      {events.map((a) => (
        <Link className="article-row" key={a.id} href={articleUrl(a)}>
          <small>
            {key(a.content.metadata.start)}
            {a.content.metadata.end
              ? " — " + String(a.content.metadata.end)
              : ""}{" "}
            · {label(a.content.type)}
          </small>
          <strong>{a.content.title}</strong>
          {a.content.description}
        </Link>
      ))}
      <Link href="/catalog?space=Archive">Открыть архив →</Link>
    </>
  );
}
