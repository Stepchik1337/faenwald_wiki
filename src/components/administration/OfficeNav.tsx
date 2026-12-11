"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function OfficeNav({
  links,
}: {
  links: { href: string; title: string }[];
}) {
  const path = usePathname();
  return (
    <nav className="office-nav" aria-label="Инструменты управления">
      {links.map(({ href, title }) => (
        <Link
          key={href}
          href={href}
          aria-current={
            (
              href === "/manage"
                ? path === href
                : path === href ||
                  path.startsWith(href + "/") ||
                  (href === "/manage/reports" &&
                    path.startsWith("/manage/review/"))
            )
              ? "page"
              : undefined
          }
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}
