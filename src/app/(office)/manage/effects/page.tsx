import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { listEffects } from "@/server/game-effects";
import { EconomyRules } from "@/components/effects/EconomyRules";
import { readModifierRules } from "@/server/economy-modifiers";
import { EffectWorkspace } from "@/components/effects/EffectWorkspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requirePageAccount();
  const data = await listEffects(actor.id, null, await searchParams);
  if (!data) notFound();
  const rules = await readModifierRules(actor.id);
  return (
    <EffectWorkspace
      data={data}
      account={actor.id}
      rules={rules && <EconomyRules data={rules} />}
    />
  );
}
