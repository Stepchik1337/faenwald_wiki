import { WorkspaceMode, WikiViewProvider } from "@/components/WorkspaceMode";
import { visibleArticles } from "@/server/reading";
import { actor } from "@/server/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { categories, articleUrl } from "@/server/articles";
import { Navigation } from "@/components/Navigation";
import { Monogram } from "@/components/Monogram";
import { ExportDialog, SearchShortcut } from "@/components/Controls";
import "./globals.css";
import "katex/dist/katex.min.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "FAENWALD WIKI", template: "%s · FAENWALD WIKI" },
  description: "Энциклопедия мира Фенвальд, игровые правила и архив",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [cats, articles] = await Promise.all([categories(), visibleArticles()]);
  const authenticated = Boolean(await actor());
  return (
    <html lang="ru" data-mode="reading" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&family=Cormorant+Garamond:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <WikiViewProvider>
          <a className="skip" href="#content">
            К содержимому
          </a>
          <header>
            <Link className="brand" href="/" aria-label="FAENWALD WIKI">
              <Monogram />
              <span className="brand-wordmark">
                FAENWALD <span>WIKI</span>
              </span>
            </Link>
            <form action="/catalog" role="search">
              <input
                id="global-search"
                name="q"
                placeholder="Поиск по энциклопедии… Ctrl K"
                aria-label="Поиск по энциклопедии"
              />
            </form>
            <div className="header-actions">
              <WorkspaceMode />
              <Link
                href={authenticated ? "/admin" : "/catalog"}
                className="header-catalog"
              >
                {authenticated ? "Мои статьи" : "Каталог"}
              </Link>
              {authenticated ? (
                <Link
                  className="help-button"
                  href="/admin/guide"
                  aria-label="Руководство администратора"
                >
                  ?
                </Link>
              ) : (
                <Link className="quiet-link" href="/login">
                  Войти
                </Link>
              )}
            </div>
          </header>
          <nav className="spaces" aria-label="Пространства">
            <Link href="/catalog?space=Lore">Мир Фенвальда</Link>
            <Link href="/catalog?space=Rules">Игровой справочник</Link>
            <Link href="/catalog?space=Archive">Архив</Link>
          </nav>
          <div className="shell">
            <aside className="sidebar">
              <Navigation
                categories={cats}
                articles={articles.map((a) => ({
                  id: a.public_id,
                  title: a.content.title,
                  url: articleUrl(a),
                  categoryId: a.content.categoryId,
                }))}
              />
            </aside>
            <main id="content">{children}</main>
          </div>
          <footer>
            FAENWALD WIKI · Авторский мир и база знаний{" "}
            <ExportDialog categories={cats} authenticated={authenticated} />
          </footer>
          <SearchShortcut />
        </WikiViewProvider>
      </body>
    </html>
  );
}
