import Link from "next/link";
import type { ReactNode } from "react";
import WikiLayout from "@/app/(wiki)/layout";
import { stateStatusNames } from "@/domain/game-states";
import { currentAccount } from "@/server/auth";
import { readPlayer } from "@/server/player-workspace";
import { GameTurnBanner } from "../GameTurnBanner";
import { WorkspaceIcon } from "../ui/WorkspaceIcon";
import "./player.css";

import { navigation, type Section } from "@/server/player-navigation";
export async function PlayerShell({
  id = null,
  section = "overview",
  children,
}: {
  id?: string | null;
  section?: Section;
  children: ReactNode;
}) {
  const user = await currentAccount();
  const data = user && (await readPlayer(user.id, id, section === "overview"));
  if (!data) return <WikiLayout>{children}</WikiLayout>;
  const { choices, cycles } = data;
  const state = choices.find((s) => s.id === id);
  const cycle = cycles.find((c) => c.state_id === id);
  const base = "/states/" + id;
  return (
    <div
      className="player-space"
      data-state-id={id ?? undefined}
      data-release="UX-05"
    >
      <div className="player-grid">
        <div className="player-rail">
          {state && (
            <div className="player-context">
              {choices.length > 1 ? (
                <details key={state.id}>
                  <summary aria-label={"Сменить государство · " + state.name}>
                    {state.name}
                  </summary>
                  <div>
                    {choices.map((s) => (
                      <Link
                        key={s.id}
                        prefetch={false}
                        aria-current={s.id === id ? "true" : undefined}
                        href={
                          "/states/" +
                          s.id +
                          (navigation(data, s).find(
                            ([key]) => key === section,
                          )?.[2] ?? "")
                        }
                      >
                        {s.name} · {stateStatusNames[s.status]}
                        {s.id === id && " ✓"}
                      </Link>
                    ))}
                  </div>
                </details>
              ) : (
                <strong>{state.name}</strong>
              )}
              <small>
                {stateStatusNames[state.status]} ·{" "}
                {state.membership === "OWNER" ? "Владелец" : "Управляющий"}
              </small>
            </div>
          )}
          <nav aria-label={state ? "Разделы государства" : "Кабинет игрока"}>
            {state ? (
              navigation(data, state).map(([key, title, path, icon]) => (
                <Link
                  key={key}
                  prefetch={false}
                  href={base + path}
                  aria-current={section === key ? "page" : undefined}
                >
                  <WorkspaceIcon name={icon} />
                  {title}
                </Link>
              ))
            ) : (
              <>
                <Link href="/profile" aria-current="page">
                  <WorkspaceIcon name="home" />
                  Профиль игрока
                </Link>
                <Link href="/states?view=mine">
                  <WorkspaceIcon name="flag" />
                  Мои государства
                </Link>
                <Link href="/states/analytics">
                  <WorkspaceIcon name="chart" />
                  Мировая статистика
                </Link>
              </>
            )}
          </nav>
          <div className="player-clock">
            <GameTurnBanner />
            {state && data.access.reports && (
              <Link href={base + "/reports"}>
                {!cycle
                  ? "Вне отчётности"
                  : cycle.next_id
                    ? (cycle.draft_id ? "Черновик" : "Следующий отчёт") +
                      " · ход " +
                      cycle.next_number
                    : "Отчётность завершена"}
                {cycle?.overdue ? " · долг " + cycle.overdue : ""}
              </Link>
            )}
          </div>
        </div>
        <main id="content">{children}</main>
      </div>
    </div>
  );
}
