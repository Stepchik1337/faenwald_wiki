import { AdminShell } from "@/components/administration/AdminShell";
import { officeNavigation } from "@/domain/office-navigation";
import { canManagePlatform, allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import type { ReactNode } from "react";
import "@/components/administration/office.css";

export default async function OfficeLayout({
  children,
}: {
  children: ReactNode;
}) {
  const account = await requirePageAccount();
  return (
    <AdminShell
      name={account.name}
      groups={officeNavigation(account)}
      guide={allows(account, "wiki.article.read.restricted")}
      administration={canManagePlatform(account)}
    >
      {children}
    </AdminShell>
  );
}
