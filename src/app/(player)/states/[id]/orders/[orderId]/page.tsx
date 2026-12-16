import { PlayerShell } from "@/components/player/PlayerShell";
import { registryReturn } from "@/domain/registry-navigation";
import { notFound } from "next/navigation";
import { currentAccount } from "@/server/auth";
import { listOrders, readOrder } from "@/server/game-orders";
import { OrderDocument } from "@/components/orders/OrderPages";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; orderId: string }>;
  searchParams: Promise<{ registryFrom?: string; edit?: string }>;
}) {
  const { id, orderId } = await params;
  const account = await currentAccount();
  const data = await readOrder(account?.id ?? null, orderId, id);
  if (!data) notFound();
  const editing = (await searchParams).edit === "1";
  const turns =
    editing && data.canRevise && data.order.status === "RETURNED"
      ? (await listOrders(account?.id ?? null, id, {}))?.turns
      : undefined;
  return (
    <PlayerShell id={id} section="orders">
      <OrderDocument
        editing={editing}
        data={data}
        turns={turns}
        registryBack={registryReturn(
          (await searchParams).registryFrom,
          `/states/${id}/orders`,
        )}
      />
    </PlayerShell>
  );
}
