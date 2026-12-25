import { allows, canManagePlatform, type Account } from "./accounts";
import { canReviewReports, canUseRegistry } from "./administration";

export type OfficeIcon =
  | "home"
  | "flag"
  | "scroll"
  | "chart"
  | "calendar"
  | "scales"
  | "sliders"
  | "book"
  | "plus"
  | "layers"
  | "users"
  | "shield"
  | "list";
type OfficeLink = {
  href: string;
  label: string;
  icon: OfficeIcon;
  exact?: boolean;
  alternate?: string;
};
export type OfficeGroup = { label: string; links: OfficeLink[] };

export function officeNavigation(actor: Account): OfficeGroup[] {
  const can = (permission: Parameters<typeof allows>[1]) =>
    allows(actor, permission);
  const wiki = can("wiki.article.read.restricted");
  function entry(
    visible: boolean,
    href: string,
    label: string,
    icon: OfficeIcon,
    options: Pick<OfficeLink, "exact" | "alternate"> = {},
  ) {
    return visible ? [{ href, label, icon, ...options }] : [];
  }
  return [
    {
      label: "Обзор",
      links: entry(
        canManagePlatform(actor),
        "/manage",
        "Административный центр",
        "home",
        { exact: true },
      ),
    },
    {
      label: "Игровой мир",
      links: [
        ...entry(
          can("map.province.edit"),
          "/manage/provinces",
          "Провинции",
          "flag",
        ),
        ...entry(
          canUseRegistry(actor),
          "/manage/states",
          "Государства",
          "flag",
        ),
        ...entry(
          can("orders.read.all"),
          "/manage/orders",
          "Игровые приказы",
          "scroll",
        ),
        ...entry(
          canReviewReports(actor),
          "/manage/reports",
          "Отчётность",
          "chart",
          { alternate: "/manage/review" },
        ),
        ...entry(
          can("turns.manage"),
          "/manage/turns",
          "Игровое время",
          "calendar",
        ),
      ],
    },
    {
      label: "Игровые механики",
      links: [
        ...entry(
          !actor.suspended && actor.roles.includes("SUPERADMIN"),
          "/manage/battle-rules",
          "Боевая конституция",
          "shield",
        ),
        ...entry(
          can("reforms.manage"),
          "/manage/reforms",
          "Реформы и эффекты",
          "scales",
        ),
        ...entry(
          can("effects.read.all"),
          "/manage/effects",
          "Игровые модификаторы",
          "sliders",
        ),
        ...entry(
          can("analytics.settings"),
          "/manage/analytics",
          "Настройки статистики",
          "chart",
        ),
      ],
    },
    {
      label: "Энциклопедия",
      links: [
        ...entry(wiki, "/admin", "Статьи", "book", {
          exact: true,
          alternate: "/admin/edit",
        }),
        ...entry(
          wiki && can("wiki.article.create"),
          "/admin/new",
          "Создать статью",
          "plus",
        ),
        ...entry(
          wiki && can("wiki.taxonomy.manage"),
          "/admin/taxonomy",
          "Категории и теги",
          "layers",
        ),
      ],
    },
    {
      label: "Управление",
      links: [
        ...entry(
          can("users.read") || can("users.manage"),
          "/manage/users",
          "Пользователи",
          "users",
        ),
        ...entry(
          can("roles.read") || can("permissions.read"),
          "/manage/roles",
          "Роли и разрешения",
          "shield",
        ),
        ...entry(can("audit.read"), "/manage/audit", "Журнал действий", "list"),
      ],
    },
  ].filter(({ links }) => links.length > 0);
}
