import { formatTurnDate } from "@/domain/game-turns";
import { readTurnClock } from "@/server/game-turns";
import { TurnClock } from "./TurnClock";

export async function GameTurnBanner() {
  const clock = await readTurnClock();
  if (!clock) return <p className="muted">Игровая кампания ещё не началась</p>;
  const { active, timeZone, pausedAt } = clock;
  return (
    <TurnClock
      number={active.number}
      period={`${active.start_year}–${active.end_year}`}
      name={active.name}
      endsAt={active.ends_at}
      displayDate={formatTurnDate(active.ends_at, timeZone)}
      timeZone={timeZone}
      pausedAt={pausedAt}
    />
  );
}
