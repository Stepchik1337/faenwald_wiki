import { Library } from "../../_library/Library";
import { Activity, publications } from "../../_library/Activity";
import Link from "next/link";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ article?: string; page?: string }>;
}) {
  const { article, page } = await searchParams;
  const n = Math.min(10000, Math.max(1, Math.floor(Number(page) || 1)));
  const events = await publications(article, n);
  const url = (page: number) =>
    "/catalog/changes?" +
    new URLSearchParams({ page: String(page), article: article || "" });
  return (
    <Library active="Правки">
      {article && <Link href="/catalog/changes">← Все правки</Link>}
      <h1>{article ? "История правок" : "Правки"}</h1>
      <p>Опубликованные редакции. Время указано по UTC.</p>
      <Activity events={events} />
      <nav className="pagination">
        {n > 1 && <Link href={url(n - 1)}>← Назад</Link>}
        {events[0]?.total > n * 30 && <Link href={url(n + 1)}>Далее →</Link>}
      </nav>
    </Library>
  );
}
