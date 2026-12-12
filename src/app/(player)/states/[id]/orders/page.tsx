import { PlayerShell } from "@/components/player/PlayerShell";
import { notFound } from "next/navigation";
import { currentAccount } from "@/server/auth";
import { listOrders } from "@/server/game-orders";
import { OrderRegister } from "@/components/orders/OrderPages";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const account = await currentAccount();
  const data = await listOrders(account?.id ?? null, id, await searchParams);
  if (!data) notFound();
  return (
    <PlayerShell id={id} section="orders">
      <OrderRegister
        data={data}
        draftsOnly={!!data.actorId && (await searchParams).view === "drafts"}
      />
    </PlayerShell>
  );
}
