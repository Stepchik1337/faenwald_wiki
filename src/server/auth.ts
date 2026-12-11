import { RequestError } from "@/server/http";
import { cache } from "react";
import { getServerSession, type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { loadAccount, verifyCredentials, requestAddress } from "./accounts";
import { allows } from "@/domain/accounts";
import type { Actor } from "@/domain/content";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Учётная запись FAENWALD",
      credentials: {
        login: { type: "text" },
        email: { type: "email" },
        password: { type: "password" },
      },
      async authorize(credentials) {
        const identifier = credentials?.login || credentials?.email;
        if (!identifier || !credentials?.password) return null;
        return verifyCredentials(
          identifier,
          credentials.password,
          requestAddress(await headers()),
        );
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.sessionEpoch =
          (user as { sessionEpoch?: number }).sessionEpoch ?? 0;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const identity = session.user as { id?: string; sessionEpoch?: number };
        identity.id = token.sub;
        identity.sessionEpoch =
          typeof token.sessionEpoch === "number" ? token.sessionEpoch : 0;
      }
      return session;
    },
  },
};

export const currentAccount = cache(async () => {
  const session = await getServerSession(authOptions);
  const identity = session?.user as
    { id?: string; sessionEpoch?: number } | undefined;
  const account = identity?.id ? await loadAccount(identity.id) : null;
  return account &&
    !account.suspended &&
    account.session_epoch === (identity?.sessionEpoch ?? 0)
    ? account
    : null;
});
export const actor = cache(async (): Promise<Actor | null> => {
  const account = await currentAccount();
  if (!account || !allows(account, "wiki.article.read.restricted")) return null;
  return {
    id: account.id,
    name: account.name,
    role: allows(account, "wiki.article.read.private")
      ? "Administrator"
      : "Editor",
  };
});
export async function requireAccount() {
  const account = await currentAccount();
  if (!account)
    throw new RequestError(403, "Доступ запрещён. Войдите в аккаунт.");
  return account;
}
export async function requirePageAccount() {
  const account = await currentAccount();
  if (!account) redirect("/login");
  return account;
}
export async function requireActor(admin = false) {
  const a = await actor();
  if (!a || (admin && !allows(await currentAccount(), "wiki.taxonomy.manage")))
    throw new RequestError(403, "Доступ запрещён");
  return a;
}
export async function requirePageActor(admin = false) {
  if (!(await currentAccount())) redirect("/login");
  const a = await actor();
  if (!a || (admin && !allows(await currentAccount(), "wiki.taxonomy.manage")))
    notFound();
  return a;
}
export async function assertOrigin() {
  const origin = (await headers()).get("origin");
  const expected = process.env.NEXTAUTH_URL;
  if (!origin || !expected || origin !== new URL(expected).origin)
    throw new RequestError(403, "Недопустимый источник запроса");
}
