import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { visibleArticles } from "@/server/reading";
import { allows } from "@/domain/accounts";
import { readFeatured, selectFeatured } from "@/server/featured";
import { FeaturedEditor } from "@/components/FeaturedEditor";
import { actor, currentAccount } from "@/server/auth";
import Link from "next/link";
import { articleUrl, categories } from "@/server/articles";
import { label } from "@/domain/i18n";
import { platformSections } from "@/domain/platform";
import { LocalLibrary } from "@/components/Controls";
import { DecorativePlate } from "@/components/DecorativePlate";
import { Monogram } from "@/components/Monogram";
export default async function Home() {
  const [articles, cats, editor, account, selection] = await Promise.all([
    visibleArticles(),
    categories(),
    actor(),
    currentAccount(),
    readFeatured(),
  ]);
  const recent = [...articles]
    .sort((a, b) =>
      String(b.published_at).localeCompare(String(a.published_at)),
    )
    .slice(0, 6);
  const {
    available,
    pins,
    featured: introductory,
  } = selectFeatured(articles, selection.ids);
  const roots = cats.filter((c) => c.space === "Lore" && !c.parent_id);
  return (
    <div className="landing-page" data-selection="featured">
      <section className="landing-hero" aria-labelledby="landing-title">
        <p className="landing-kicker">ВСЕЛЕННАЯ ФЕНВАЛЬДА</p>
        <h1 id="landing-title" className="landing-title">
          <span>FAENWALD</span>
          <span>WPG</span>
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
      <section className="landing-spaces" aria-label="Разделы платформы">
        {Object.values(platformSections).map((section) => (
          <Link
            className={`landing-space space-tone-${section.accent}`}
            href={section.href}
            key={section.href}
          >
            <span className="landing-number">
              <ActionIcon
                name={
                  section.href === "/map"
                    ? "map"
                    : section.href === "/states"
                      ? "flag"
                      : "book"
                }
              />
              {section.number}
            </span>
            <h2>{section.title}</h2>
            <p>{section.description}</p>
            <span className="landing-space-action">
              {section.action} <span aria-hidden="true">→</span>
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
            <ActionIcon name="book" />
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
            <ActionIcon name="book" />
            Мои статьи
          </Link>
          <Link className="button" href="/admin/guide">
            <ActionIcon name="help" />
            Руководство
          </Link>
        </section>
      )}
      {introductory.length > 0 && (
        <section id="articles" className="landing-featured">
          <div className="landing-section-header">
            <h2>Статьи энциклопедии</h2>
            {allows(account, "wiki.article.publish") && (
              <FeaturedEditor
                key={selection.version}
                version={selection.version}
                pinned={pins.map((a) => a.public_id)}
                options={available.map((a) => ({
                  id: a.public_id,
                  title: a.content.title,
                  space: label(a.content.space),
                }))}
              />
            )}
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
          WPG <Monogram />
        </span>
      </div>
    </div>
  );
}
