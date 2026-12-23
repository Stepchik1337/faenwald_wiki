import Link from "next/link";
import { actor } from "@/server/auth";
import { visibleArticles } from "@/server/reading";
import { readPredicate, articleUrl } from "@/server/articles";
import { db, rows, sql } from "@/server/db";
import { Library, tone, Badge } from "../../_library/Library";
import { label } from "@/domain/i18n";
import s from "../../_library/library.module.css";

const keys = ["start", "end", "birth", "death", "date"] as const;
function year(date: string) {
  const match = /^(-?\d{1,9})(?:\s*г\.?|\s+год)?$/iu.exec(date);
  return match ? Number(match[1]) : null;
}

export default async function Timeline({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const all = await visibleArticles();
  const byId = new Map(all.map((a) => [a.public_id, a]));
  const records = await rows<{ public_id: string; dates: string }>(
    db,
    sql`
SELECT public_id,json_extract(published,'$.metadata.start','$.metadata.end','$.metadata.birth','$.metadata.death','$.metadata.date') dates FROM articles WHERE ${readPredicate(await actor())} AND published->>'type' IN ('Character','War','Historical event','Document')`,
  );
  const entries = records
    .flatMap((r) => {
      const a = byId.get(r.public_id);
      if (!a) return [];
      const dates = JSON.parse(r.dates) as (string | null)[];
      return keys.flatMap((key, i) => {
        const date = dates[i]?.trim();
        return date ? [{ a, key, date, year: year(date) }] : [];
      });
    })
    .sort(
      (x, y) =>
        (x.year ?? Infinity) - (y.year ?? Infinity) ||
        x.a.content.title.localeCompare(y.a.content.title, "ru"),
    );
  const filters = [...new Set(entries.map((e) => e.a.content.type))];
  const list = entries.filter((e) => !type || e.a.content.type === type);
  return (
    <Library active="Хронология">
      <h1>Хронология</h1>
      <p>
        Даты из опубликованных статей. Записи без однозначного года приведены
        отдельно в авторской записи.
      </p>
      <nav className={s.row}>
        <Link
          className={s.pill}
          aria-current={!type || undefined}
          href="/catalog/timeline"
        >
          Всё
        </Link>
        {filters.map((t) => (
          <Link
            className={s.pill}
            key={t}
            aria-current={type === t || undefined}
            href={"/catalog/timeline?type=" + encodeURIComponent(t)}
          >
            {label(t)}
          </Link>
        ))}
      </nav>
      {!list.length && (
        <p className={s.meta}>В этих статьях пока нет заполненных дат.</p>
      )}
      {[true, false].map((sorted) => {
        const group = list.filter((e) => (e.year !== null) === sorted);
        return (
          group.length > 0 && (
            <section key={String(sorted)} className={s.track}>
              <h2 className={s.band}>
                {sorted ? "По годам" : "Другие датировки"}
              </h2>
              {group.map(({ a, key, date }) => (
                <div
                  key={a.id + key}
                  className={s.point}
                  style={tone(a.content.type)}
                >
                  <div>
                    {date}
                    <small>{label(key)}</small>
                  </div>
                  <div>
                    <Link href={articleUrl(a)}>{a.content.title}</Link>{" "}
                    <Badge type={a.content.type} />
                    <small>{a.content.description}</small>
                  </div>
                </div>
              ))}
            </section>
          )
        );
      })}
    </Library>
  );
}
