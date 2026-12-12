import { GameTurnBanner } from "@/components/GameTurnBanner";
import Link from "next/link";
import { redirect } from "next/navigation";
import { allows } from "@/domain/accounts";
import { currentAccount } from "@/server/auth";
import { listStates } from "@/server/game-states";
import {
  GameStateList,
  ListPages,
  pageNumber,
} from "@/components/GameStateList";

export const metadata = { title: "Данные о государстве" };

export default async function States({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  const { view, page: rawPage } = await searchParams;
  const account = await currentAccount();
  const mine = view === "mine";
  if (mine && !account) redirect("/login");
  const page = pageNumber(rawPage);
  const states = await listStates(account, mine, (page - 1) * 40);
  return (
    <section
      className="game-office"
      data-schema="010_world_analytics.sql"
      data-release="UX-01/02-home"
    >
      <h1>{mine ? "Мои государства" : "Данные о государстве"}</h1>
      <GameTurnBanner />
      <nav className="game-actions" aria-label="Каталог государств">
        <Link href="/states" aria-current={!mine ? "page" : undefined}>
          Каталог
        </Link>
        {account && (
          <Link
            href="/states?view=mine"
            aria-current={mine ? "page" : undefined}
          >
            Мои государства
          </Link>
        )}
        {allows(account, "state.create") && (
          <Link className="button" href="/states/new">
            Создать государство
          </Link>
        )}
        <Link href="/states/calculator">Пробный калькулятор</Link>
        {allows(account, "reforms.read") && (
          <Link href="/states/reforms">Справочник реформ</Link>
        )}
        <Link href="/states/analytics">Мировая статистика</Link>
      </nav>
      <GameStateList states={states.slice(0, 40)} />
      <ListPages
        page={page}
        hasNext={states.length > 40}
        href={(n) => "/states?" + (mine ? "view=mine&" : "") + "page=" + n}
      />
    </section>
  );
}
