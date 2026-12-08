import { visibleArticles } from "@/server/reading";
import { actor } from "@/server/auth";
import Link from "next/link";
import { articleUrl, categories } from "@/server/articles";
import { label } from "@/domain/i18n";
import { LocalLibrary } from "@/components/Controls";
import { DecorativePlate } from "@/components/DecorativePlate";
import { Monogram } from "@/components/Monogram";
export default async function Home() {
  const [articles, cats, editor] = await Promise.all([
    visibleArticles(),
    categories(),
    actor(),
  ]);
  const recent = [...articles]
    .sort((a, b) =>
      String(b.published_at).localeCompare(String(a.published_at)),
    )
    .slice(0, 6);
  const introductory = articles.slice(0, 3);
  const roots = cats.filter((c) => c.space === "Lore" && !c.parent_id);
  return (
    <div className="landing-page">
      <section className="landing-hero" aria-labelledby="landing-title">
        <p className="landing-kicker">ВСЕЛЕННАЯ ФЕНВАЛЬДА</p>
        <h1 id="landing-title" className="landing-title">
          <span>FAENWALD</span>
          <span>WIKI</span>
        </h1>
        <div className="landing-hero-plate">
          <DecorativePlate />
          <div className="landing-hero-copy">
            <p>Цифровая энциклопедия мира Фенвальда</p>
            <Link className="landing-cta" href="/catalog">
              Исследовать энциклопедию <span>→</span>
            </Link>
          </div>
        </div>
      </section>
      <section className="landing-spaces" aria-label="Разделы энциклопедии">
        {(["Lore", "Rules", "Archive"] as const).map((space, i) => (
          <Link
            className={"landing-space space-tone-" + i}
            href={"/catalog?space=" + space}
            key={space}
          >
            <span className="landing-number">0{i + 1}</span>
            <h2>{label(space)}</h2>
            <p>
              {
                [
                  "География, народы и общество",
                  "Механики, титулы и дипломатия",
                  "Документы и хроника событий",
                ][i]
              }
            </p>
            <span className="landing-space-action">
              {["Исследовать", "Открыть", "Просмотреть"][i]} <span>→</span>
            </span>
          </Link>
        ))}
      </section>
      <section id="sections" className="landing-index">
        <div className="landing-section-intro">
          <span className="landing-kicker">НАЧНИТЕ С ЛЮБОГО РАЗДЕЛА</span>
          <h2>
            Мир, правила,
            <br />
            история.
          </h2>
          <p>
            Открывайте статьи, следуйте внутренним ссылкам и находите связи
            между понятиями. Всё, что собрано в вики, — в одном каталоге.
          </p>
          <Link href="/catalog" className="landing-text-link">
            Все статьи →
          </Link>
        </div>
        <div className="landing-category-list">
          {roots.map((c) => (
            <Link key={c.id} href={"/categories/" + c.id}>
              <span>{c.name}</span>
              <span aria-hidden="true">↗</span>
            </Link>
          ))}
        </div>
      </section>
      {editor && (
        <section
          className="landing-author-tools"
          aria-label="Инструменты автора"
        >
          <div>
            <strong>Продолжить работу над миром</strong>
            <p>
              Откройте нужную категорию: создание статьи уже находится внутри
              раздела.
            </p>
          </div>
          <Link className="button" href="/admin">
            Мои статьи
          </Link>
          <Link className="button" href="/admin/guide">
            ? Руководство
          </Link>
        </section>
      )}
      {introductory.length > 0 && (
        <section id="articles" className="landing-featured">
          <div className="landing-section-header">
            <h2>Статьи энциклопедии</h2>
            <Link href="/catalog">Смотреть все →</Link>
          </div>
          <div className="landing-featured-layout">
            <DecorativePlate variant={1} />
            <div className="landing-featured-list">
              {introductory.map((a, i) => (
                <Link
                  className="landing-featured-article"
                  href={articleUrl(a)}
                  key={a.id}
                >
                  <span className="landing-number">0{i + 1}</span>
                  <h3>{a.content.title}</h3>
                  <p>{a.content.description}</p>
                  <span className="landing-text-link">Читать →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section className="landing-recent">
          <div className="landing-section-header">
            <h2>Недавно опубликовано</h2>
            <Link href="/catalog">Весь каталог →</Link>
          </div>
          <div className="landing-recent-grid">
            {recent.map((a) => (
              <Link
                href={articleUrl(a)}
                key={a.id}
                className="landing-recent-entry"
              >
                <h3>{a.content.title}</h3>
                <p>{a.content.description}</p>
                <span className="landing-recent-meta">
                  {cats.find((c) => c.id === a.content.categoryId)?.name ||
                    label(a.content.space)}
                  <span>Читать ↗</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <LocalLibrary
        articles={articles.map((a) => ({
          id: a.public_id,
          title: a.content.title,
        }))}
      />
      <div className="landing-colophon" aria-hidden="true">
        <span>FAENWALD</span>
        <span>
          WIKI <Monogram />
        </span>
      </div>
    </div>
  );
}
