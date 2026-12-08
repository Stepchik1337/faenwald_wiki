import { label } from "@/domain/i18n";
import { actor } from "@/server/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Logout } from "@/components/Editor";
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const a = await actor();
  if (!a) redirect("/login");
  return (
    <>
      <nav className="admin-nav" aria-label="Навигация редакции">
        <Link className="button" href="/admin">
          Статьи
        </Link>
        <Link className="button" href="/admin/new">
          Создать статью
        </Link>
        {a.role === "Administrator" && (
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
