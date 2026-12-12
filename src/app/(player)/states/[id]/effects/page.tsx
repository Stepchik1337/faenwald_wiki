import { PlayerShell } from "@/components/player/PlayerShell";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { listEffects } from "@/server/game-effects";
import { EffectWorkspace } from "@/components/effects/EffectWorkspace";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePageAccount();
  const { id } = await params;
  const data = await listEffects(actor.id, id, await searchParams);
  if (!data) notFound();
  return (
    <PlayerShell id={id} section="effects">
      <EffectWorkspace data={data} />
    </PlayerShell>
  );
}
