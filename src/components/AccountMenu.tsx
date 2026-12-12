"use client";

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
        <Link href="/profile">Профиль</Link>
        <Link href="/profile#my-states">Мои государства</Link>
        {wiki && <Link href="/admin">Мои статьи</Link>}
        {administration && <Link href="/manage">Управление</Link>}
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })}>
          Выйти
        </button>
      </div>
    </details>
  );
}
