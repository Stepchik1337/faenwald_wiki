import { allows } from "@/domain/accounts";
import Link from "next/link";
import type { Player } from "@/server/player-workspace";
import { orderStatuses } from "@/domain/game-orders";
import { effectStatuses } from "@/domain/game-effects";
import { stateStatusNames } from "@/domain/game-states";
import { SectionPanel } from "../ui/Workspace";
import { number } from "@/domain/economy/format";

type Row = { title: string; href: string; stamp?: string; rank?: number };
function Lines({ items, empty }: { items: Row[]; empty: string }) {
  return items.length ? (
    <ul className="player-lines">
      {items.map((item, i) => (
        <li key={i}>
          <Link href={item.href}>{item.title}</Link>
          {item.stamp && (
            <time dateTime={item.stamp}>
              {new Date(item.stamp).toLocaleString("ru-RU", {
                timeZone: "UTC",
                dateStyle: "short",
                timeStyle: "short",
              })}{" "}
              UTC
            </time>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p className="muted">{empty}</p>
  );
}
export function PlayerBrief({ data, id }: { data: Player; id?: string }) {
  const {
    orders,
    documents,
    choices,
    effects,
    cycles,
    history,
    changes,
    access,
    account,
  } = data;
  const base = "/states/" + id;
  const tasks: Row[] = [];
  const events: Row[] = [];
  const verdicts: Row[] = [];
  for (const state of choices) {
    if (id && state.id !== id) continue;
    const root = "/states/" + state.id;
    const prefix = id ? "" : state.name + " · ";
    const cycle = cycles.find((c) => c.state_id === state.id);
    if (
      cycle?.next_id &&
      state.status === "ACTIVE" &&
      account &&
      (cycle.draft_id || allows(account, "reports.submit"))
    ) {
      tasks.push({
        rank: cycle.overdue ? 0 : 2,
        href: root + "/reports/" + cycle.next_id,
        title:
          prefix +
          (cycle.overdue ? "Пропущено ходов · " + cycle.overdue + ". " : "") +
          (cycle.draft_id ? "Продолжить черновик" : "Заполнить отчёт") +
          " за ход " +
          cycle.next_number,
      });
    }
    const returned = orders.find(
      (o) => o.state_id === state.id && o.status === "RETURNED",
    );
    if (returned)
      tasks.push({
        rank: 1,
        title: prefix + "Возвращено на доработку · " + returned.count,
        href: root + "/orders?status=RETURNED",
      });
    for (const e of effects.filter((e) => e.state_id === state.id)) {
      const href = root + "/effects?status=" + e.status;
      if (e.ending)
        tasks.push({
          rank: 3,
          href,
          title: prefix + "Завершают действие в этом ходу · " + e.ending,
        });
      if (e.status === "PENDING")
        tasks.push({
          rank: 4,
          href,
          title: prefix + "Ожидают настройки администрацией · " + e.count,
        });
      events.push({
        href,
        title: "Получен модификатор · " + effectStatuses[e.status],
        stamp: e.stamp,
      });
    }
  }
  for (const doc of documents) {
    const resolved = doc.status === "RESOLVED";
    const state = choices.find((s) => s.id === doc.state_id);
    if (!state) continue;
    const item = {
      title:
        (id ? "" : state.name + " · ") +
        (resolved ? "Вердикт опубликован" : "Возврат на доработку") +
        " · " +
        doc.title,
      href:
        "/states/" +
        doc.state_id +
        "/orders/" +
        doc.id +
        (resolved ? "#verdict" : "#history"),
      stamp: doc.stamp,
    };
    events.push(item);
    if (resolved) verdicts.push(item);
  }
  for (const r of history)
    events.push({
      href: base + "/reports/" + r.turn_id,
      title: "Завершён отчёт за ход " + r.number,
      stamp: r.stamp,
    });
  for (const c of changes)
    events.push({
      href: base,
      title: "Статус изменён · " + stateStatusNames[c.target],
      stamp: c.stamp,
    });
  const [last, prior] = history;
  return (
    <div className="player-brief">
      <SectionPanel title="Требует внимания">
        <Lines
          items={tasks.sort((a, b) => a.rank! - b.rank!)}
          empty="Сейчас нет обязательных действий."
        />
      </SectionPanel>
      {id && access.reports && (
        <SectionPanel title="Завершённый ход">
          {last ? (
            <>
              <Link href={base + "/reports/" + last.turn_id}>
                Ход {last.number} · открыть итог
              </Link>
              <p>
                Чистый доход {number(last.net)} · Казна {number(last.treasury)}
              </p>
              {prior && last.net != null && prior.net != null ? (
                <p>
                  Изменение дохода к ходу {prior.number} ·{" "}
                  {last.net > prior.net ? "+" : ""}
                  {number(last.net - prior.net)}
                </p>
              ) : (
                <small>Нет предыдущего результата для сравнения</small>
              )}
            </>
          ) : (
            <p>Завершённых отчётов пока нет.</p>
          )}
        </SectionPanel>
      )}
      {access.orders && (
        <SectionPanel title={id ? "Канцелярия" : "Последние вердикты"}>
          {id && (
            <div className="player-counts">
              {(["SUBMITTED", "REVIEW", "RETURNED"] as const).map((key) => (
                <Link key={key} href={base + "/orders?status=" + key}>
                  {orderStatuses[key]} ·{" "}
                  {orders.find((o) => o.status === key)?.count ?? 0}
                </Link>
              ))}
            </div>
          )}
          <Lines
            items={verdicts.slice(0, 4)}
            empty="Опубликованных вердиктов пока нет."
          />
        </SectionPanel>
      )}
      {id && access.effects && (
        <SectionPanel title="Игровые модификаторы">
          <Lines
            items={effects.map((e) => ({
              title: effectStatuses[e.status] + " · " + e.count,
              href: base + "/effects?status=" + e.status,
            }))}
            empty="Нет действующих или ожидающих эффектов."
          />
        </SectionPanel>
      )}
      {id && (
        <SectionPanel title="Последние события">
          <Lines
            items={events
              .sort((a, b) => b.stamp!.localeCompare(a.stamp!))
              .slice(0, 6)}
            empty="Событий пока нет."
          />
        </SectionPanel>
      )}
    </div>
  );
}
