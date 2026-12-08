import { getServerSession, type NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { db, rows, sql } from "./db";
import type { Actor } from "@/domain/content";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Локальная учётная запись",
      credentials: { email: { type: "email" }, password: { type: "password" } },
      async authorize(credentials) {
        if (
          !credentials?.email ||
          !credentials.password ||
          credentials.password.length > 200
        )
          return null;
        const key = credentials.email.toLowerCase().slice(0, 254);
        const attempts = await rows<{ count: number }>(
          db,
          sql`INSERT INTO login_attempts(key,count,expires_at) VALUES(${key},1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN login_attempts.expires_at<now() THEN 1 ELSE login_attempts.count+1 END, expires_at=CASE WHEN login_attempts.expires_at<now() THEN now()+interval '15 minutes' ELSE login_attempts.expires_at END RETURNING count`,
        );
        if (attempts[0].count > 10) return null;
        const [user] = await rows<
          Actor & { email: string; password_hash: string }
        >(db, sql`SELECT * FROM users WHERE email=${key}`);
        if (!user || !(await compare(credentials.password, user.password_hash)))
          return null;
        await db.execute(sql`DELETE FROM login_attempts WHERE key=${key}`);
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user) (session.user as { id?: string }).id = token.sub;
      return session;
    },
  },
};
export async function actor(): Promise<Actor | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  return (
    (
      await rows<Actor>(db, sql`SELECT id,role,name FROM users WHERE id=${id}`)
    )[0] || null
  );
}
export async function requireActor(admin = false) {
  const a = await actor();
  if (!a || (admin && a.role !== "Administrator"))
    throw new Error("Доступ запрещён");
  return a;
}
export async function requirePageActor(admin = false) {
  const a = await actor();
  if (!a) redirect("/login");
  if (admin && a.role !== "Administrator") notFound();
  return a;
}
export async function assertOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  const expected = process.env.NEXTAUTH_URL;
  if (
    !origin ||
    !expected ||
    new URL(origin).origin !== new URL(expected).origin
  )
    throw new Error("Недопустимый источник запроса");
}
