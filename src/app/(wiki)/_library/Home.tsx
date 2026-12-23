import { readFeatured, selectFeatured } from "@/server/featured";
import { articleUrl } from "@/server/articles";
import { visibleArticles } from "@/server/reading";
import Link from "next/link";
import { Library } from "./Library";
import { Sections } from "./Sections";
import { Filters } from "./Catalogue";
import { publications, Activity } from "./Activity";
import s from "./library.module.css";
export async function Home() {
  const [all, pins, events] = await Promise.all([
    visibleArticles(),
    readFeatured(),
    publications("", 1, 5),
  ]);
  const { featured } = selectFeatured(all, pins.ids);
  return (
    <Library active="Главная">
      <div className={s.intro}>
        <div>
          <div className={s.welcome}>
            <h1>Статьи энциклопедии</h1>
            <p>
              Мир Фенвальда, правила игры и архив документов. Изучайте историю
              земель, устройство государств и связи между ними.
            </p>
            <p className={s.meta}>
              Опубликовано статей · {all.length}　 Правок с публикациями ·{" "}
              {events[0]?.total || 0}
            </p>
            <div className={s.row}>
              <Link className="button" href="/catalog/sections">
                Разделы вики
              </Link>
              <Link className="button" href="/catalog/timeline">
                Хронология
              </Link>
              <Link className="button" href="/catalog?search=1">
                Весь каталог →
              </Link>
            </div>
          </div>
          {featured.length > 0 && (
            <>
              <h2>Избранные статьи</h2>
              {featured.map((a) => (
                <Link className={s.feature} key={a.id} href={articleUrl(a)}>
                  <b>{a.content.title}</b>
                  <span className={s.excerpt}>{a.content.description}</span>
                </Link>
              ))}
            </>
          )}
        </div>
        <aside className={s.panel}>
          <h2>Недавняя деятельность</h2>
          <Activity events={events} compact />
          <div className={s.entry}>
            <Link href="/catalog/changes">Все правки →</Link>
          </div>
        </aside>
      </div>
      <h2>Разделы вики</h2>
      <Sections />
      <h2>Поиск по вики</h2>
      <Filters p={{}} />
    </Library>
  );
}
