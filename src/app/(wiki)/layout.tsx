import { WikiBar } from "@/components/WikiBar";
import { visibleArticles } from "@/server/reading";
import { actor } from "@/server/auth";
import { categories, articleUrl } from "@/server/articles";
import { Navigation } from "@/components/Navigation";
import { ExportDialog } from "@/components/Controls";
export default async function WikiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [cats, articles, editor] = await Promise.all([
    categories(),
    visibleArticles(),
    actor(),
  ]);
  const authenticated = Boolean(editor);
  return (
    <>
      <WikiBar />
      <div className="shell wiki-shell">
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
        FAENWALD WPG · Авторский мир и база знаний{" "}
        <ExportDialog categories={cats} authenticated={authenticated} />
      </footer>
    </>
  );
}
