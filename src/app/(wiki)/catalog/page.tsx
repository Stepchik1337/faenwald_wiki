import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { actor } from "@/server/auth";
import { label } from "@/domain/i18n";
import Link from "next/link";
import { visibleArticles } from "@/server/reading";
import { searchSchema, search } from "@/server/search";
import { categories, tags, articleUrl } from "@/server/articles";
import { spaces, types, canons } from "@/domain/content";
async function catalogResults(input: Record<string, string | undefined>) {
  const p = searchSchema.parse(input);
  if (!p.q.trim() && !p.subtype) {
    const list = (await visibleArticles())
      .filter(
        ({ content: c }) =>
          (!p.space || c.space === p.space) &&
          (!p.category || c.categoryId === p.category) &&
          (!p.tag || c.tagIds.includes(p.tag)) &&
          (!p.canon || c.canonicity === p.canon) &&
          (!p.type || c.type === p.type),
      )
      .sort(
        (a, b) =>
          (p.sort === "newest"
            ? String(b.published_at).localeCompare(String(a.published_at))
            : 0) ||
          a.content.title.localeCompare(b.content.title, "ru") ||
          a.public_id.localeCompare(b.public_id),
      );
    const articles = list.slice((p.page - 1) * 20, p.page * 20);
    if (articles.every((a) => a.content.description))
      return { articles, page: p.page, total: list.length };
  }
  return search(p, await actor());
}
export default async function Catalog({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const p = await searchParams;
  const clean = Object.fromEntries(Object.entries(p).filter(([, v]) => v));
  const [result, cats, ts] = await Promise.all([
    catalogResults(clean),
    categories(),
    tags(),
  ]);
  const view =
    p.view === "table" ? "table" : p.view === "cards" ? "cards" : "list";
  function viewUrl(next: string) {
    const params = new URLSearchParams(clean as Record<string, string>);
    params.set("view", next);
    return "/catalog?" + params;
  }
  function page(n: number) {
    return (
      "/catalog?" +
      new URLSearchParams({ ...clean, page: String(n) } as Record<
        string,
        string
      >)
    );
  }
  return (
    <>
      <p className="eyebrow">КАТАЛОГ И ПОИСК</p>
      <h1>Статьи энциклопедии</h1>
      <form action="/catalog" className="filters">
        <input type="hidden" name="view" value={view} />
        <label>
          Поиск
          <input
            name="q"
            defaultValue={p.q}
            placeholder="Название, термин или ID"
          />
        </label>
        <label>
          Пространство
          <select name="space" defaultValue={p.space}>
            <option value="">Все</option>
            {spaces.map((s) => (
              <option value={s} key={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Категория
          <select name="category" defaultValue={p.category}>
            <option value="">Все</option>
            {cats.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Тег
          <select name="tag" defaultValue={p.tag}>
            <option value="">Все</option>
            {ts.map((t) => (
              <option value={t.id} key={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Тип
          <select name="type" defaultValue={p.type}>
            <option value="">Все</option>
            {types.map((t) => (
              <option value={t} key={t}>
                {label(t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Подтип
          <input
            name="subtype"
            maxLength={100}
            defaultValue={p.subtype}
            placeholder="Все подтипы"
          />
        </label>
        <label>
          Каноничность
          <select name="canon" defaultValue={p.canon}>
            <option value="">Все</option>
            {canons.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Порядок
          <select name="sort" defaultValue={p.sort}>
            <option value="relevance">По релевантности</option>
            <option value="name">По алфавиту</option>
            <option value="newest">Сначала новые</option>
          </select>
        </label>
        <button className="primary">
          <ActionIcon name="search" />
          Найти
        </button>
      </form>
      <p role="status">Найдено: {result.total}.</p>
      <nav className="wiki-tabs" aria-label="Вид каталога">
        {Object.entries({
          list: "Список",
          cards: "Карточки",
          table: "Таблица",
        }).map(([id, name]) => (
          <Link
            key={id}
            href={viewUrl(id)}
            aria-current={view === id ? "page" : undefined}
          >
            {name}
          </Link>
        ))}
        <Link href="/catalog">Сбросить фильтры</Link>
      </nav>
      {view === "table" ? (
        <div className="wiki-table" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {[
                  "Статья",
                  "Тип",
                  "Категория",
                  "Пространство",
                  "Каноничность",
                ].map((t) => (
                  <th key={t} scope="col">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.articles.map((a) => (
                <tr key={a.id}>
                  <th scope="row">
                    <Link href={articleUrl(a)}>{a.content.title}</Link>
                  </th>
                  <td>{label(a.content.type)}</td>
                  <td>
                    {cats.find((c) => c.id === a.content.categoryId)?.name ||
                      "—"}
                  </td>
                  <td>{label(a.content.space)}</td>
                  <td>{label(a.content.canonicity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={"wiki-" + view}>
          {result.articles.map((a) => (
            <Link className="article-row" href={articleUrl(a)} key={a.id}>
              <span className="row-type">{label(a.content.type)}</span>
              <strong>
                <Highlight text={a.content.title} q={p.q || ""} />
              </strong>
              <span>
                <Highlight
                  text={
                    a.content.description ||
                    ("markdown" in a.content
                      ? String(a.content.markdown).slice(0, 200)
                      : "")
                  }
                  q={p.q || ""}
                />
              </span>
            </Link>
          ))}
        </div>
      )}
      {!result.total && (
        <p>
          Статьи не найдены. Попробуйте другое название или снимите фильтры.
        </p>
      )}
      <nav className="pagination" aria-label="Страницы">
        {result.page > 1 && <Link href={page(result.page - 1)}>← Назад</Link>}
        <span>Страница {result.page}</span>
        {result.page * 20 < result.total && (
          <Link href={page(result.page + 1)}>Далее →</Link>
        )}
      </nav>
    </>
  );
}
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
