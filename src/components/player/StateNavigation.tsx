"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WorkspaceIcon } from "../ui/WorkspaceIcon";
import { RouteHint } from "../ui/RouteHint";

export function StateNavigation({
  signedIn,
  reforms,
}: {
  signedIn: boolean;
  reforms: boolean;
}) {
  const path = usePathname();
  const links = [
    ["/states", "Каталог", "flag"],
    ["/profile#my-states", "Мои государства", "layers"],
    ["/states/reforms", "Справочник реформ", "book"],
    ["/states/analytics", "Мировая статистика", "chart"],
  ] as const;
  return (
    <nav className="state-nav" aria-label="Каталог государств">
      <div>
        {links.map(([href, title, icon]) => {
          if ((icon === "layers" && !signedIn) || (icon === "book" && !reforms))
            return null;
          const active = path === href.split("#")[0];
          return (
            <Link
              key={href}
              aria-label={title}
              href={href}
              aria-current={active ? "page" : undefined}
            >
              <WorkspaceIcon name={icon} />
              <span>{title}</span>
              <small>
                {
                  {
                    flag: "Каталог",
                    layers: "Мои",
                    chart: "Статистика",
                    book: "Реформы",
                  }[icon]
                }
              </small>
              <RouteHint />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
