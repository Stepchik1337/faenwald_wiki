import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { listOrders } from "@/server/game-orders";
import { OrderRegister } from "@/components/orders/OrderPages";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePageAccount();
  const data = await listOrders(actor.id, null, await searchParams);
  if (!data) notFound();
  return <OrderRegister data={data} account={actor.id} />;
}
