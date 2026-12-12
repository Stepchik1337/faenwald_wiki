import { registryReturn } from "@/domain/registry-navigation";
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
  searchParams: Promise<{ officeFrom?: string; registryFrom?: string }>;
}) {
  const { orderId } = await params;
  const actor = await requirePageAccount();
  const data = await readOrder(actor.id, orderId, undefined, true);
  if (!data) notFound();
  const q = await searchParams;
  return (
    <OrderDocument
      data={data}
      admin
      registryBack={registryReturn(q.registryFrom, "/manage/orders")}
      officeBack={queueReturn(q.officeFrom)}
    />
  );
}
