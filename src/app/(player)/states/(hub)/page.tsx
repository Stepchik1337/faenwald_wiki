import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { GameTurnBanner } from "@/components/GameTurnBanner";
import {
  GameStateList,
  ListPages,
  pageNumber,
} from "@/components/GameStateList";
import { PageHeading } from "@/components/ui/Workspace";
import { ActionIcon, WorkspaceIcon } from "@/components/ui/WorkspaceIcon";
import { allows } from "@/domain/accounts";
import { stateStatusNames } from "@/domain/game-states";
import { currentAccount } from "@/server/auth";
import { listStates } from "@/server/game-states";

export const metadata = { title: "Данные о государстве" };
type Filters = { view?: string; q?: string; status?: string; page?: string };
export default async function States({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const [raw, account] = await Promise.all([searchParams, currentAccount()]);
  if (raw.view === "mine") redirect(account ? "/profile#my-states" : "/login");
  const q = typeof raw.q === "string" ? raw.q.trim().slice(0, 120) : "";
  const page = pageNumber(raw.page);
  const filterable =
    allows(account, "state.read.own") || allows(account, "state.read.all");
  const status =
    filterable &&
    typeof raw.status === "string" &&
    Object.hasOwn(stateStatusNames, raw.status)
      ? raw.status
      : "";
  const states = await listStates(account, false, (page - 1) * 40, {
    q,
    status,
  });
  function href(next: number) {
    const params = new URLSearchParams({ page: String(next) });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    return "/states?" + params;
  }
  return (
    <section
      className="game-office state-directory"
      data-schema="010_world_analytics.sql"
      data-release="UX-05.2"
    >
      <PageHeading
        title="Данные о государстве"
        actions={
          allows(account, "state.create") && (
            <Link className="button primary create-state" href="/states/new">
              <WorkspaceIcon name="plus" />
              Создать государство
            </Link>
          )
        }
      >
        <GameTurnBanner />
      </PageHeading>
      <section className="directory-panel">
        <div className="directory-tools">
          <h2>Государства</h2>
          <Form key={q + ":" + status} action="/states">
            <input
              type="search"
              aria-label="Название или столица"
              name="q"
              maxLength={120}
              placeholder="Название или столица"
              defaultValue={q}
            />
            {filterable && (
              <select
                aria-label="Статус государства"
                name="status"
                defaultValue={status}
              >
                <option value="">Все статусы</option>
                {Object.entries(stateStatusNames).map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            )}
            <button type="submit">
              <ActionIcon name="search" />
              Найти
            </button>
            {(status || q || page > 1) && <Link href="/states">Сбросить</Link>}
          </Form>
        </div>
        {states.length ? (
          <GameStateList states={states.slice(0, 40)} />
        ) : (
          <div className="directory-empty">
            <WorkspaceIcon name="flag" />
            <h3>
              {q || status || page > 1
                ? "Нет совпадений"
                : "Государств пока нет"}
            </h3>
            {q || status || page > 1 ? (
              <Link href="/states">Показать весь каталог</Link>
            ) : (
              <Link href="/help#state">Инструкция по созданию →</Link>
            )}
          </div>
        )}
        <ListPages page={page} hasNext={states.length > 40} href={href} />
      </section>
    </section>
  );
}
