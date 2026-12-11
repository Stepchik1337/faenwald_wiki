import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { listEffects } from "@/server/game-effects";
import { EffectWorkspace } from "@/components/effects/EffectWorkspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePageAccount();
  const data = await listEffects(actor.id, null, await searchParams);
  if (!data) notFound();
  return <EffectWorkspace data={data} />;
}
