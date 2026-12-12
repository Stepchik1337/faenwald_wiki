import { PlayerShell } from "@/components/player/PlayerShell";
import Link from "next/link";
import { registryReturn } from "@/domain/registry-navigation";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageAccount } from "@/server/auth";
import { readEffectHistory } from "@/server/game-effects";
import { effectText } from "@/domain/reforms";
import "@/components/effects/effects.css";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ effectId: string }>;
  searchParams: Promise<{ registryFrom?: string }>;
}) {
  const actor = await requirePageAccount();
  const { effectId } = await params;
  if (!z.uuid().safeParse(effectId).success) notFound();
  const history = await readEffectHistory(actor.id, effectId);
  if (!history?.length) notFound();
  const from = (await searchParams).registryFrom;
  const back =
    registryReturn(from, "/manage/effects") ??
    registryReturn(from, `/states/${history[0].state_id}/effects`);
  return (
    <PlayerShell id={history[0].state_id} section="effects">
      <section className="game-office effect-workspace">
        {back && <Link href={back}>← К реестру модификаторов</Link>}
        <h1>История модификатора</h1>
        <p>{history[0].name}</p>
        <ol className="effect-history">
          {history.map((item) => (
            <li key={item.version}>
              <h2>
                Редакция {item.version} · ход {item.recorded_turn}
              </h2>
              <p>
                {item.name} · {item.metric_name} ·{" "}
                {effectText(
                  item.direction === "DECREASE"
                    ? -item.magnitude
                    : item.magnitude,
                  item.units,
                  item.dimension,
                )}
              </p>
              <p>
                {item.revoked
                  ? "Действие прекращено"
                  : item.start_turn === null
                    ? "Ожидает настройки"
                    : `С хода ${item.start_turn}${item.end_turn === null ? " · Постоянный" : ` по ход ${item.end_turn} включительно`}`}
              </p>
              {item.description && (
                <p className="effect-description">{item.description}</p>
              )}
              <p>Основание · {item.reason}</p>
              <time dateTime={item.created_at}>
                {item.created_at.slice(0, 16).replace("T", " ")} UTC
              </time>
            </li>
          ))}
        </ol>
      </section>
    </PlayerShell>
  );
}
