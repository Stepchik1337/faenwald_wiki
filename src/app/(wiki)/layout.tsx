import { WorkspaceMode } from "@/components/WorkspaceMode";
import { visibleArticles } from "@/server/reading";
import { canManagePlatform } from "@/domain/accounts";
import { AccountMenu } from "@/components/AccountMenu";
import { actor, currentAccount } from "@/server/auth";
import Link from "next/link";
import { categories, articleUrl } from "@/server/articles";
import { Navigation } from "@/components/Navigation";
import { PlatformNavigation } from "@/components/PlatformNavigation";
import { Monogram } from "@/components/Monogram";
import { ExportDialog } from "@/components/Controls";
export default async function WikiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [cats, articles, editor, account] = await Promise.all([
    categories(),
    visibleArticles(),
    actor(),
    currentAccount(),
  ]);
  const authenticated = Boolean(editor);
  return (
    <>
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
          ) : null}
          {account ? (
            <AccountMenu
              name={account.name}
              administration={canManagePlatform(account)}
            />
          ) : (
            <>
              <Link className="quiet-link" href="/login">
                Войти
              </Link>
              <Link className="quiet-link" href="/register">
                Регистрация
              </Link>
            </>
          )}
        </div>
      </header>
      <PlatformNavigation />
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
    </>
  );
}
