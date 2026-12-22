"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function WikiBar() {
  const path = usePathname();
  return (
    <nav aria-label="Энциклопедия" className="wiki-bar">
      {[
        ["/", "Главная"],
        ["/catalog", "Каталог"],
        ["/sections", "Разделы"],
        ["/chronicle", "Хронология"],
        ["/recent", "Публикации"],
        ["/random", "Случайная статья"],
      ].map(([href, name]) => (
        <Link
          key={href}
          href={href}
          prefetch={href === "/random" ? false : undefined}
          aria-current={path === href ? "page" : undefined}
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
