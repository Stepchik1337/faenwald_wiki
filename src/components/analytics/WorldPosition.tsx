import Link from "next/link";
import { metrics } from "@/domain/world-analytics";
import { readWorldPositions } from "@/server/world-analytics";

export async function WorldPosition({
  actorId,
  stateId,
  turn,
}: {
  actorId: string | null;
  stateId: string;
  turn?: string;
}) {
  const data = await readWorldPositions(actorId, stateId, turn);
  if (!data?.values.length) return null;
  return (
    <section className="game-panel" aria-label="Положение в мире">
      <h2>Положение в мире · Ход {data.selected.number}</h2>
      <dl className="game-facts">
        {data.values.map(({ metric, rank, sample, rank_delta }) => (
          <div key={metric}>
            <dt>
              <Link
                href={`/states/analytics?turn=${data.selected.id}&metric=${metric}&focus=${stateId}#ranking`}
              >
                {metrics[metric].title}
              </Link>
            </dt>
            <dd>
              {rank} из {sample}
              {rank_delta
                ? ` · ${rank_delta > 0 ? "↑" : "↓"} ${Math.abs(rank_delta)}`
                : ""}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
