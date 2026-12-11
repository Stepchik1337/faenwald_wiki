import Link from "next/link";
import { stateStatusNames } from "@/domain/game-states";
import type { GameState } from "@/server/game-states";

export function pageNumber(raw?: string) {
  return /^\d{1,5}$/.test(raw ?? "") ? Math.max(1, Number(raw)) : 1;
}

export function ListPages({
  page,
  hasNext,
  href,
}: {
  page: number;
  hasNext: boolean;
  href: (page: number) => string;
}) {
  if (!hasNext && page === 1) return null;
  return (
    <nav className="game-actions" aria-label="Страницы">
      {page > 1 && <Link href={href(page - 1)}>← Назад</Link>}
      {hasNext && <Link href={href(page + 1)}>Далее →</Link>}
    </nav>
  );
}

export function GameStateList({
  states,
  manage = false,
}: {
  states: GameState[];
  manage?: boolean;
}) {
  if (!states.length)
    return <p className="muted">В этом списке пока нет государств.</p>;
  return (
    <ul className="game-state-list">
      {states.map((state) => (
        <li key={state.id}>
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
          <span>
            {stateStatusNames[state.status]}
            {state.membership
              ? " · " +
                (state.membership === "OWNER" ? "Владелец" : "Управляющий")
              : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
