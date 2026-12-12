import { AdminShell } from "@/components/administration/AdminShell";
import { officeNavigation } from "@/domain/office-navigation";
import { requirePageAccount } from "@/server/auth";
import type { ReactNode } from "react";
import "@/components/administration/office.css";

export default async function OfficeLayout({
  children,
}: {
  children: ReactNode;
}) {
  const account = await requirePageAccount();
  return <AdminShell groups={officeNavigation(account)}>{children}</AdminShell>;
}
