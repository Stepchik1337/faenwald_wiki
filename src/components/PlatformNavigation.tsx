"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { platformSections } from "@/domain/platform";

export function PlatformNavigation() {
  const pathname = usePathname();

  return (
    <nav className="platform-nav" aria-label="Основные разделы">
      {Object.values(platformSections).map(({ href, title }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}
