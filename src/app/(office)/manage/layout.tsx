import { requirePageAccount } from "@/server/auth";
import type { ReactNode } from "react";

export default async function ManageLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requirePageAccount();
  return children;
}
