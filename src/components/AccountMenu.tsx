"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";

export function AccountMenu({
  name,
  administration,
}: {
  name: string;
  administration: boolean;
}) {
  return (
    <details className="account-menu">
      <summary>{name}</summary>
      <div>
        <Link href="/profile">Профиль</Link>
        <Link href="/states?view=mine">Мои государства</Link>
        {administration && <Link href="/manage">Управление</Link>}
        <button type="button" onClick={() => signOut({ callbackUrl: "/" })}>
          Выйти
        </button>
      </div>
    </details>
  );
}
