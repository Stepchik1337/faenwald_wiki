import { PlayerShell } from "@/components/player/PlayerShell";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import Link from "next/link";
import { requirePageAccount } from "@/server/auth";
import { listOrders, readOrder } from "@/server/game-orders";
import { PlayerDraft } from "@/components/orders/PlayerDraft";
import "@/components/orders/orders.css";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ draft?: string }>;
}) {
  const { id } = await params;
  const account = await requirePageAccount();
  const data = await listOrders(account.id, id, {});
  if (!data?.canCreate) notFound();
  const { draft } = await searchParams;
  if (!z.uuid().safeParse(draft).success || !draft)
    redirect(`/states/${id}/orders/new?draft=${randomUUID()}`);
  if (await readOrder(account.id, draft, id))
    redirect(`/states/${id}/orders/${draft}`);
  return (
    <PlayerShell id={id} section="orders">
      <section className="game-office order-office">
        <Link href={`/states/${id}/orders`}>← Канцелярия</Link>
        <header className="order-title">
          <div>
            <h1>Составить приказ</h1>
            <p>{data.state?.name}</p>
          </div>
        </header>
        <PlayerDraft
          actor={account.id}
          state={id}
          id={draft}
          turns={data.turns}
        />
      </section>
    </PlayerShell>
  );
}
