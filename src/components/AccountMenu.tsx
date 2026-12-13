"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import Link from "next/link";
import { signOut } from "next-auth/react";

export function AccountMenu({
  name,
  administration,
  wiki,
}: {
  name: string;
  administration: boolean;
  wiki: boolean;
}) {
  return (
    <details className="account-menu">
      <summary>{name}</summary>
      <div>
        <Link href="/profile">
          <ActionIcon name="profile" />
          Профиль
        </Link>
        <Link href="/profile#my-states">
          <ActionIcon name="flag" />
          Мои государства
        </Link>
        {wiki && (
          <Link href="/admin">
            <ActionIcon name="book" />
            Мои статьи
          </Link>
        )}
        {administration && (
          <Link href="/manage">
            <ActionIcon name="shield" />
            Управление
          </Link>
        )}
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })}>
          <ActionIcon name="logout" />
          Выйти
        </button>
      </div>
    </details>
  );
}
