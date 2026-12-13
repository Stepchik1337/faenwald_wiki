"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
type Category = {
  id: string;
  name: string;
  space: string;
  parent_id: string | null;
};
export function Navigation({
  categories,
  articles,
}: {
  categories: Category[];
  articles: {
    id: string;
    title: string;
    url: string;
    categoryId: string | null;
  }[];
}) {
  const path = usePathname();
  const [expanded, setExpanded] = useState<string[]>([]);
  useEffect(() => {
    setExpanded(JSON.parse(localStorage.getItem("categories") || "[]"));
  }, []);
  function node(c: Category) {
    const open = expanded.includes(c.id);
    return (
      <div key={c.id} className="tree-node">
        <div className="tree-row">
          <button
            aria-expanded={open}
            aria-label={"Раскрыть " + c.name}
            onClick={() => {
              const next = open
                ? expanded.filter((id) => id !== c.id)
                : [...expanded, c.id];
              setExpanded(next);
              localStorage.setItem("categories", JSON.stringify(next));
            }}
          >
            {open ? "−" : "+"}
          </button>
          <Link href={"/categories/" + c.id}>{c.name}</Link>
        </div>
        {open && (
          <div className="tree-children">
            {categories.filter((ch) => ch.parent_id === c.id).map(node)}
            {articles
              .filter((a) => a.categoryId === c.id)
              .map((a) => (
                <Link
                  aria-current={path === a.url ? "page" : undefined}
                  className="tree-article"
                  href={a.url}
                  key={a.id}
                >
                  {a.title}
                </Link>
              ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <nav aria-label="Дерево энциклопедии">
      <Link href="/catalog" className="catalog-link">
        <ActionIcon name="book" />
        Все статьи →
      </Link>
      {["Lore", "Rules", "Archive"].map((space, i) => (
        <section key={space}>
          <h3>
            <ActionIcon name={i === 0 ? "map" : i === 1 ? "book" : "archive"} />
            {["Мир Фенвальда", "Игровой справочник", "Архив"][i]}
          </h3>
          {categories
            .filter((c) => c.space === space && !c.parent_id)
            .map(node)}
        </section>
      ))}
    </nav>
  );
}
