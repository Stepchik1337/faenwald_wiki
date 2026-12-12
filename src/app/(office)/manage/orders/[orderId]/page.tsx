import { queueReturn } from "@/domain/office-queue";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { readOrder } from "@/server/game-orders";
import { OrderDocument } from "@/components/orders/OrderPages";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ officeFrom?: string }>;
}) {
  const { orderId } = await params;
  const actor = await requirePageAccount();
  const data = await readOrder(actor.id, orderId, undefined, true);
  if (!data) notFound();
  return (
    <OrderDocument
      data={data}
      admin
      officeBack={queueReturn((await searchParams).officeFrom)}
    />
  );
}
