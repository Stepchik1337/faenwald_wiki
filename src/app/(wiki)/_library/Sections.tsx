import { spaces, types } from "@/domain/content";
import { label } from "@/domain/i18n";
import { visibleArticles } from "@/server/reading";
import { categories } from "@/server/articles";
import Link from "next/link";
import { Badge } from "./Library";
import s from "./library.module.css";

export async function Sections() {
  const [all, cats] = await Promise.all([visibleArticles(), categories()]);
  return (
    <div className={s.groups}>
      {spaces.map((space) => {
        const list = all.filter((a) => a.content.space === space);
        return (
          <section className={s.panel} key={space}>
            <h2>
              <Link href={"/catalog?space=" + space}>
                {label(space)} · {list.length}
              </Link>
            </h2>
            {types.map((type) => {
              const items = list.filter((a) => a.content.type === type);
              if (!items.length) return null;
              const ids = new Set(items.map((a) => a.content.categoryId));
              return (
                <div key={type} className={s.entry}>
                  <Link
                    className={s.spread}
                    href={"/catalog?" + new URLSearchParams({ space, type })}
                  >
                    <Badge type={type} />
                    <b>{items.length}</b>
                  </Link>
                  <div>
                    {cats
                      .filter((c) => ids.has(c.id))
                      .map((c) => (
                        <Link
                          key={c.id}
                          href={
                            "/catalog?" +
                            new URLSearchParams({ space, type, category: c.id })
                          }
                        >
                          {c.name}
                        </Link>
                      ))}
                  </div>
                </div>
              );
            })}
            {!list.length && (
              <p className={s.entry}>Нет опубликованных статей</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
