import { EmptyState, StatusBadge } from "./ui/Workspace";
import Link from "next/link";
import { stateStatusNames } from "@/domain/game-states";
import type { GameState } from "@/server/game-states";

export function pageNumber(raw?: string) {
  return /^\d{1,5}$/.test(raw ?? "") ? Math.max(1, Number(raw)) : 1;
}

export { Pagination as ListPages } from "./ui/Workspace";

export function GameStateList({
  states,
  manage = false,
}: {
  states: GameState[];
  manage?: boolean;
}) {
  if (!states.length)
    return <EmptyState>В этом списке пока нет государств.</EmptyState>;
  return (
    <ul className={manage ? "game-state-list" : "state-records"}>
      {states.map((state) => (
        <li key={state.id}>
          {!manage && (
            <span className="state-seal" aria-hidden>
              {state.name.slice(0, 1)}
            </span>
          )}
          <div>
            <Link
              href={
                manage
                  ? "/manage?state=" + state.id + "#state-controls"
                  : "/states/" + state.id
              }
            >
              {state.name}
            </Link>
            <p>
              {state.capital} · {state.government}
            </p>
          </div>
          <StatusBadge
            tone={
              state.status === "ACTIVE"
                ? "positive"
                : state.status === "DRAFT"
                  ? "warning"
                  : "neutral"
            }
          >
            {stateStatusNames[state.status]}
            {state.membership
              ? " · " +
                (state.membership === "OWNER" ? "Владелец" : "Управляющий")
              : ""}
          </StatusBadge>
          {!manage && (
            <span aria-hidden className="state-go">
              →
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
