"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { platformSections } from "@/domain/platform";

export function PlatformNavigation({
  open,
  profile,
}: {
  open: boolean;
  profile: boolean;
}) {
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
          <ActionIcon
            name={
              href === "/states" ? "flag" : href === "/map" ? "map" : "book"
            }
          />
          {title}
        </Link>
      ))}
      <Link
        href="/battle"
        title="Тактические сражения"
        aria-label="Тактические сражения"
        aria-current={pathname === "/battle" ? "page" : undefined}
      >
        <ActionIcon name="shield" />
        <span>Сражения</span>
      </Link>
      {profile && (
        <Link
          href="/profile"
          aria-current={pathname === "/profile" ? "page" : undefined}
        >
          <ActionIcon name="profile" />
          Профиль
        </Link>
      )}
    </nav>
  );
}
