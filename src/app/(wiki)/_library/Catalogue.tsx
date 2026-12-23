import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { actor } from "@/server/auth";
import { label } from "@/domain/i18n";
import Link from "next/link";
import { visibleArticles } from "@/server/reading";
import { searchSchema, search } from "@/server/search";
import { categories, tags, articleUrl } from "@/server/articles";
import { spaces, types } from "@/domain/content";
async function catalogResults(input: Record<string, string | undefined>) {
  const p = searchSchema.parse(input);
  if (!p.q.trim()) {
    const list = (await visibleArticles())
      .filter(
        ({ content: c }) =>
          (!p.space || c.space === p.space) &&
          (!p.category || c.categoryId === p.category) &&
          (!p.tag || c.tagIds.includes(p.tag)) &&
          (!p.type || c.type === p.type),
      )
      .sort(
        (a, b) =>
          a.content.title.localeCompare(b.content.title, "ru") ||
          a.public_id.localeCompare(b.public_id),
      );
    const articles = list.slice((p.page - 1) * 20, p.page * 20);
    if (articles.every((a) => a.content.description))
      return { articles, page: p.page, total: list.length };
  }
  return search(p, await actor());
}
import { Library, Badge, tone } from "./Library";
import { accessibleArticles } from "@/server/articles";
import s from "./library.module.css";
import { notFound } from "next/navigation";
export type Params = Record<string, string | undefined>;
export async function Filters({ p }: { p: Params }) {
  const [cats, ts] = await Promise.all([categories(), tags()]);
  return (
    <form action="/catalog" className="filters">
      <input type="hidden" name="view" value={p.view || "cards"} />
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
      <button className="primary">
        <ActionIcon name="search" />
        Найти
      </button>
    </form>
  );
}
export async function Catalogue({
  params,
  children,
  title,
}: {
  params: Params;
  children?: React.ReactNode;
  title?: string;
}) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v && typeof v === "string"),
  ) as Record<string, string>;
  const parsed = searchSchema.safeParse(clean);
  if (!parsed.success) notFound();
  const p = parsed.data;
  const [result, cats, all] = await Promise.all([
    catalogResults(clean),
    categories(),
    visibleArticles(),
  ]);
  const table = clean.view === "table";
  function url(change: Params) {
    const q = new URLSearchParams({ ...clean, page: "1" });
    for (const [k, v] of Object.entries(change))
      if (v) q.set(k, v);
      else q.delete(k);
    return "/catalog?" + q;
  }
  function page(n: number) {
    return url({ page: String(n) });
  }
  const items = await accessibleArticles(
    undefined,
    await actor(),
    result.articles.map((a) => a.public_id),
  );
  const data = new Map(items.map((a) => [a.id, a.content]));
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const targets = new Map(all.map((a) => [a.public_id, a.content.title]));
  const options = all.filter(
    ({ content: c }) =>
      (!p.space || c.space === p.space) &&
      (!p.type || c.type === p.type) &&
      (!p.tag || c.tagIds.includes(p.tag)),
  );
  const categoriesInUse = cats
    .map((c) => ({
      ...c,
      count: options.filter((a) => a.content.categoryId === c.id).length,
    }))
    .filter((c) => c.count);
  return (
    <Library active={p.q || clean.search ? "Поиск по вики" : "Разделы"}>
      <Link href="/catalog/sections">Разделы</Link>
      {p.space && (
        <>
          {" "}
          / <Link href={"/catalog?space=" + p.space}>{label(p.space)}</Link>
        </>
      )}
      <h1>
        {title ||
          names.get(p.category || "") ||
          label(p.type || p.space || "Каталог статей")}
      </h1>
      {children}
      {p.q || clean.search ? (
        <Filters p={clean} />
      ) : (
        <details>
          <summary>Поиск и фильтры</summary>
          <Filters p={clean} />
        </details>
      )}
      <p role="status" className={s.meta}>
        Найдено: {result.total}
      </p>
      <div className={s.spread}>
        <div className={s.row}>
          {!p.q && (
            <>
              <Link
                className={s.pill}
                aria-current={!p.category || undefined}
                href={url({ category: undefined })}
              >
                Все
              </Link>
              {categoriesInUse.map((c) => (
                <Link
                  key={c.id}
                  className={s.pill}
                  aria-current={p.category === c.id || undefined}
                  href={url({ category: c.id })}
                >
                  {c.name} · {c.count}
                </Link>
              ))}
            </>
          )}
        </div>
        <div className={s.row}>
          {["Карточки", "Таблица"].map((name, i) => (
            <Link
              className={s.pill}
              key={name}
              aria-current={table === !!i || undefined}
              href={url({ view: i ? "table" : "cards", page: String(p.page) })}
            >
              {name}
            </Link>
          ))}
        </div>
      </div>
      {table ? (
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>Название</th>
                <th>Категория</th>
                <th>Описание</th>
                <th>Характеристики</th>
              </tr>
            </thead>
            <tbody>
              {result.articles.map((a) => {
                const c = data.get(a.id);
                if (!c) return null;
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={articleUrl(a)}>
                        <Highlight text={c.title} q={p.q} />
                      </Link>
                      <br />
                      <Badge type={c.type} />
                    </td>
                    <td>{names.get(c.categoryId || "")}</td>
                    <td>{c.description || c.markdown.slice(0, 160)}</td>
                    <td>
                      {Object.entries(c.metadata)
                        .filter(([, v]) => String(v ?? "").trim())
                        .map(([k, v]) => (
                          <div key={k}>
                            {label(k)} ·{" "}
                            {[v]
                              .flat()
                              .map((x) => targets.get(String(x)) || String(x))
                              .join(", ")}
                          </div>
                        ))}
                      {!Object.keys(c.metadata).length && a.public_id}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={s.grid}>
          {result.articles.map((a) => {
            const c = data.get(a.id);
            if (!c) return null;
            return (
              <Link
                key={a.id}
                href={articleUrl(a)}
                className={s.card}
                style={tone(c.type)}
              >
                {c.cover ? (
                  <img className={s.initial} src={c.cover} alt="" />
                ) : (
                  <span aria-hidden className={s.initial}>
                    {c.title[0]}
                  </span>
                )}
                <span>
                  <b>
                    <Highlight text={c.title} q={p.q} />
                  </b>
                  <small>
                    <Badge type={c.type} /> {names.get(c.categoryId || "")}
                  </small>
                  <span className={s.excerpt}>
                    <Highlight
                      text={c.description || c.markdown.slice(0, 160)}
                      q={p.q}
                    />
                  </span>
                </span>
              </Link>
            );
          })}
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
    </Library>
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
