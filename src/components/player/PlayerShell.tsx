import Link from "next/link";
import type { ReactNode } from "react";
import WikiLayout from "@/app/(wiki)/layout";
import { allows, canManagePlatform } from "@/domain/accounts";
import { stateStatusNames } from "@/domain/game-states";
import { currentAccount } from "@/server/auth";
import { readPlayer, type Player } from "@/server/player-workspace";
import { GameTurnBanner } from "../GameTurnBanner";
import { AccountMenu } from "../AccountMenu";
import { Monogram } from "../Monogram";
import { WorkspaceIcon } from "../ui/WorkspaceIcon";
import "./player.css";

const sections = [
  ["overview", "Обзор", "", "flag"],
  ["economy", "Экономика", "?module=economy", "scales"],
  ["reports", "Отчётность", "/reports", "book"],
  ["orders", "Канцелярия", "/orders", "scroll"],
  ["effects", "Игровые модификаторы", "/effects", "layers"],
  ["settings", "Управление", "?module=settings", "sliders"],
] as const;
type Section = (typeof sections)[number][0];
function navigation(data: Player, state: Player["choices"][number]) {
  return sections.filter(
    ([key]) =>
      key === "overview" ||
      (key === "settings"
        ? data.access.members ||
          allows(data.account, "state.edit.all") ||
          (state.status !== "ARCHIVED" &&
            allows(data.account, "state.edit.own"))
        : data.access[key]),
  );
}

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
  const { account, choices, cycles } = data;
  const state = choices.find((s) => s.id === id);
  const cycle = cycles.find((c) => c.state_id === id);
  const base = "/states/" + id;
  return (
    <div className="player-space" data-release="UX-04">
      <div className="player-bar">
        <Link
          href="/"
          className="player-brand"
          aria-label="Faenwald Project — на главную"
        >
          <Monogram />
          <span>Faenwald Project</span>
        </Link>
        <Link href="/catalog">Энциклопедия</Link>
        <Link href="/profile">Профиль</Link>
        <AccountMenu
          name={account.name}
          administration={canManagePlatform(account)}
        />
      </div>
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
          <div className="player-extra">
            <Link href="/states">Каталог государств</Link>
            {canManagePlatform(account) && (
              <Link href="/manage">Административный центр</Link>
            )}
          </div>
        </div>
        <main id="content">{children}</main>
      </div>
    </div>
  );
}
