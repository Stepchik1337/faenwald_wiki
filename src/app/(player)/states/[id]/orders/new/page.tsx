import { PlayerShell } from "@/components/player/PlayerShell";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { registryReturn } from "@/domain/registry-navigation";
import { requirePageAccount } from "@/server/auth";
import { listOrders, readOrder } from "@/server/game-orders";
import { PlayerDraft } from "@/components/orders/PlayerDraft";
import "@/components/orders/orders.css";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ draft?: string; registryFrom?: string }>;
}) {
  const { id } = await params;
  const account = await requirePageAccount();
  const data = await listOrders(account.id, id, {});
  if (!data?.canCreate) notFound();
  const { draft, registryFrom } = await searchParams;
  const back = registryReturn(registryFrom, `/states/${id}/orders`);
  if (!z.uuid().safeParse(draft).success || !draft)
    redirect(
      `/states/${id}/orders/new?draft=${randomUUID()}${back ? "&registryFrom=" + encodeURIComponent(back) : ""}`,
    );
  if (await readOrder(account.id, draft, id))
    redirect(`/states/${id}/orders/${draft}`);
  return (
    <PlayerShell id={id} section="orders">
      <section className="game-office order-office">
        <PlayerDraft
          key={draft}
          back={back}
          actor={account.id}
          state={id}
          id={draft}
          turns={data.turns}
        />
      </section>
    </PlayerShell>
  );
}
