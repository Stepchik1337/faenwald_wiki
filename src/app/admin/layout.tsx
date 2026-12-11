import { label } from "@/domain/i18n";
import { allows } from "@/domain/accounts";
import { requirePageActor, currentAccount } from "@/server/auth";
import Link from "next/link";
import { Logout } from "@/components/Editor";
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [a, account] = await Promise.all([
    requirePageActor(),
    currentAccount(),
  ]);
  return (
    <>
      <nav className="admin-nav" aria-label="Навигация редакции">
        <Link className="button" href="/admin">
          Статьи
        </Link>
        {allows(account, "wiki.article.create") && (
          <Link className="button" href="/admin/new">
            Создать статью
          </Link>
        )}
        {allows(account, "wiki.taxonomy.manage") && (
          <Link className="button" href="/admin/taxonomy">
            Категории и теги
          </Link>
        )}
        <Link className="button guide-link" href="/admin/guide">
          ? Руководство
        </Link>
        <span>
          {a.name}
          {a.name !== label(a.role) && ` · ${label(a.role)}`}
        </span>
        <Logout />
      </nav>
      {children}
    </>
  );
}
