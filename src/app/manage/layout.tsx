import type { ReactNode } from "react";
import { allows } from "@/domain/accounts";
import { canReviewReports, canUseRegistry } from "@/domain/administration";
import { requirePageAccount } from "@/server/auth";
import { OfficeNav } from "@/components/administration/OfficeNav";
import "@/components/administration/office.css";

export default async function ManageLayout({
  children,
}: {
  children: ReactNode;
}) {
  const actor = await requirePageAccount();
  const links = [{ href: "/manage", title: "Обзор" }];
  if (canUseRegistry(actor))
    links.push({ href: "/manage/states", title: "Государства" });
  if (allows(actor, "orders.read.all"))
    links.push({ href: "/manage/orders", title: "Игровые приказы" });
  if (canReviewReports(actor))
    links.push({ href: "/manage/reports", title: "Отчётность" });
  if (allows(actor, "users.read") || allows(actor, "users.manage"))
    links.push({ href: "/manage/users", title: "Пользователи" });
  if (allows(actor, "roles.read") || allows(actor, "permissions.read"))
    links.push({ href: "/manage/roles", title: "Роли и разрешения" });
  if (allows(actor, "turns.manage"))
    links.push({ href: "/manage/turns", title: "Игровое время" });
  if (allows(actor, "effects.read.all"))
    links.push({ href: "/manage/effects", title: "Игровые модификаторы" });
  if (allows(actor, "reforms.manage"))
    links.push({ href: "/manage/reforms", title: "Реформы и эффекты" });
  if (allows(actor, "analytics.settings"))
    links.push({ href: "/manage/analytics", title: "Настройки статистики" });
  if (allows(actor, "audit.read"))
    links.push({ href: "/manage/audit", title: "Журнал действий" });
  return (
    <div className="office-shell">
      {links.length > 1 && <OfficeNav links={links} />}
      {children}
    </div>
  );
}
