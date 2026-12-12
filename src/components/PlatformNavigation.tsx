"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { platformSections } from "@/domain/platform";

export function PlatformNavigation({ open }: { open: boolean }) {
  const pathname = usePathname();

  return (
    <nav
      id="global-nav"
      data-open={open}
      className="platform-nav"
      aria-label="Основные разделы"
    >
      {Object.values(platformSections).map(({ href, title }) => (
        <Link
          key={href}
          href={href}
          aria-current={
            pathname === href ||
            pathname.startsWith(href + "/") ||
            (href === "/catalog" &&
              ["/a/", "/categories/", "/tags/"].some((p) =>
                pathname.startsWith(p),
              )) ||
            (href === "/states" && pathname.startsWith("/effects/"))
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
