import { RequestError } from "@/server/http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { allows, type Account } from "@/domain/accounts";
import {
  canReviewReports,
  canUseRegistry,
  registrySorts,
  value,
  type OfficeQuery,
  type RegistrySort,
  type ReviewStatus,
} from "@/domain/administration";
import { audit, loadAccount, requirePermission } from "./accounts";
import { containsFolded } from "./folded-search";
import {
  queueFilters,
  type QueueItem,
  type QueueQuery,
  type QueueType,
} from "@/domain/office-queue";
import { rows, sql, now, transaction, type Executor } from "./db";
import { findState } from "./game-states";
import type { GameReport } from "./game-reports";
import type { GameTurn } from "@/domain/game-turns";

const canReadRegistryState = (actor: Account | null, status: string) =>
  canUseRegistry(actor) &&
  (status === "ACTIVE" || allows(actor, "state.read.all"));

type Period = Pick<
  GameTurn,
  "id" | "number" | "status" | "starts_at" | "ends_at"
>;
type OfficeRow = {
  id: string;
  name: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  owner: string | null;
  owner_id: string | null;
  updated_at: string;
  first_number: number | null;
  latest_number: number | null;
  latest_report: string | null;
  report_id: string | null;
  previous_report: string | null;
  next_number: number | null;
  next_report: string | null;
  report_status: string;
  overdue: number;
  review_status: ReviewStatus | null;
  population: number | null;
  treasury: number | null;
  taxes: number | null;
  productivity: number | null;
  exploitation: number | null;
  technology: number | null;
  order_strategy: string | null;
  order_tier: number | null;
};
type Note = {
  id: string;
  reviewer: string;
  status: ReviewStatus;
  comment: string;
  created_at: string;
};
type EconomySlice = Pick<
  OfficeRow,
  | "population"
  | "treasury"
  | "taxes"
  | "productivity"
  | "exploitation"
  | "technology"
  | "order_strategy"
  | "order_tier"
>;

async function periods(tx: Executor) {
  return rows<Period>(
    tx,
    sql`SELECT id,number,status,starts_at,ends_at FROM game_turns WHERE status!='PLANNED' ORDER BY number DESC LIMIT 100`,
  );
}

async function periodById(tx: Executor, id: string, available: Period[]) {
  if (!id) return available.find((turn) => turn.status === "ACTIVE") ?? null;
  return (
    available.find((turn) => turn.id === id) ??
    (
      await rows<Period>(
        tx,
        sql`SELECT id,number,status,starts_at,ends_at FROM game_turns WHERE id=${id} AND status!='PLANNED'`,
      )
    )[0] ??
    null
  );
}

function economyFields(visible: boolean) {
  return visible
    ? sql`
    json_extract(e.domain,'$.population')+json_extract(e.vassals,'$.population') AS population,
    json_extract(e.treasury,'$.opening') AS treasury,
    json_extract(l.report_result,'$.domain.result.tax')+json_extract(l.report_result,'$.vassals.result.tax') AS taxes,
    json_extract(e.domain,'$.productivity') AS productivity, json_extract(e.domain,'$.exploitation') AS exploitation,
    json_extract(e.domain,'$.technology') AS technology,
    json_extract(l.report_result,'$.domain.result.order.strategy') AS order_strategy,
    json_extract(l.report_result,'$.domain.result.order.tier') AS order_tier
  `
    : sql`NULL AS population,NULL AS treasury,NULL AS taxes,NULL AS productivity,NULL AS exploitation,NULL AS technology,NULL AS order_strategy,NULL AS order_tier`;
}

function officeItems(actor: Account, turn: Period | null, forReports: boolean) {
  const reports = canReviewReports(actor);
  const economy = !forReports && allows(actor, "economy.read.all");
  const ownerVisible = !forReports && canUseRegistry(actor);
  const number = turn?.number ?? 0;
  const eligible = sql`f.number <= ${number} AND (s.status='ACTIVE' OR (
    s.status='ARCHIVED' AND ${turn?.status === "COMPLETED" ? 1 : 0} = 1 AND
    coalesce((SELECT max(created_at) FROM game_audit WHERE object_id=s.id AND action='state.status' AND json_extract(changes,'$.to')='ARCHIVED'),s.updated_at) > ${turn?.starts_at ?? ""}
  ))`;
  return sql`
    SELECT s.id,s.name,s.status,s.updated_at,
      ${ownerVisible ? sql`coalesce(u.login,u.name) AS owner,u.id AS owner_id` : sql`NULL AS owner,NULL AS owner_id`},
      ${
        reports
          ? sql`f.number AS first_number,p.number AS latest_number,l.id AS latest_report,r.id AS report_id,n.status AS review_status,
        nt.number AS next_number,nd.id AS next_report,
        (SELECT older.id FROM game_reports older JOIN game_turns ot ON ot.id=older.turn_id
          WHERE older.state_id=s.id AND ot.number<${number} AND older.status='COMPLETED'
          ORDER BY ot.number DESC LIMIT 1) AS previous_report,
        CASE WHEN ${eligible} THEN CASE WHEN r.status='COMPLETED' THEN 'complete' WHEN r.status='DRAFT' THEN 'draft' ELSE 'new' END ELSE 'outside' END AS report_status,
        CASE WHEN ${eligible} THEN max(0,${turn?.status === "COMPLETED" ? number + 1 : number}-max(f.number,coalesce(p.number+1,f.number))) ELSE 0 END AS overdue`
          : sql`NULL AS first_number,NULL AS latest_number,NULL AS latest_report,NULL AS report_id,NULL AS previous_report,NULL AS next_number,NULL AS next_report,NULL AS review_status,'outside' AS report_status,0 AS overdue`
      },
      ${economyFields(economy)}
    FROM game_states s
    ${ownerVisible ? sql`LEFT JOIN game_state_members m ON m.state_id=s.id AND m.access='OWNER' LEFT JOIN users u ON u.id=m.user_id` : sql``}
    ${
      reports
        ? sql`LEFT JOIN game_report_enrollment g ON g.state_id=s.id
      LEFT JOIN game_turns f ON f.id=g.first_turn_id
      LEFT JOIN game_reports r ON r.state_id=s.id AND r.turn_id=${turn?.id ?? null}
      LEFT JOIN game_report_reviews n ON n.id=(SELECT id FROM game_report_reviews WHERE report_id=r.id ORDER BY created_at DESC,rowid DESC LIMIT 1)`
        : sql``
    }
    ${
      reports || economy
        ? sql`LEFT JOIN game_state_turn_progress x ON x.state_id=s.id
      LEFT JOIN game_turns p ON p.id=x.last_completed_turn_id
      LEFT JOIN game_reports l ON l.state_id=s.id AND l.turn_id=x.last_completed_turn_id`
        : sql``
    }
    ${
      reports
        ? sql`LEFT JOIN game_turns nt ON nt.number=coalesce(p.number+1,f.number) AND nt.status!='PLANNED'
      LEFT JOIN game_reports nd ON nd.state_id=s.id AND nd.turn_id=nt.id`
        : sql``
    }
    ${economy ? sql`LEFT JOIN game_state_economies e ON e.state_id=s.id` : sql``}
    WHERE ${forReports ? sql`(s.status='ACTIVE' OR g.state_id IS NOT NULL OR ${Number(allows(actor, "state.read.all"))}=1)` : allows(actor, "state.read.all") ? sql`1` : sql`s.status='ACTIVE'`}
  `;
}

function reportFilter(status: string) {
  if (status === "overdue") return sql`overdue>0`;
  if (status === "unreviewed")
    return sql`report_status='complete' AND review_status IS NULL`;
  if (status === "attention") return sql`review_status='ATTENTION'`;
  return status ? sql`report_status=${status}` : sql`1`;
}

export async function readOfficeRegistry(
  actorId: string,
  query: OfficeQuery,
  offset: number,
  forReports = false,
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (
      !actor ||
      !(forReports ? canReviewReports(actor) : canUseRegistry(actor))
    )
      return null;
    const reports = canReviewReports(actor);
    const economy = !forReports && allows(actor, "economy.read.all");
    const available = reports && forReports ? await periods(tx) : [];
    const selected = reports
      ? forReports
        ? await periodById(
            tx,
            value(query.turn) === "all" ? "" : value(query.turn),
            available,
          )
        : ((
            await rows<Period>(
              tx,
              sql`SELECT id,number,status,starts_at,ends_at FROM game_turns WHERE status='ACTIVE'`,
            )
          )[0] ?? null)
      : null;
    const status = reports
      ? value(query.report ?? (forReports ? query.status : ""), 30)
      : "";
    const q = value(query.q);
    function foldedName(column: ReturnType<typeof sql>) {
      const upper = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ";
      return q
        ? sql`(WITH RECURSIVE letters(position,label) AS (
        SELECT 1,lower(${column})
        UNION ALL SELECT position+1,replace(label,substr(${upper},position,1),substr(${upper.toLowerCase()},position,1))
        FROM letters WHERE position<=${upper.length}
      ) SELECT label FROM letters WHERE position=${upper.length + 1})`
        : sql`lower(${column})`;
    }
    const reviewQueue = forReports && value(query.turn) === "all";
    if (reviewQueue) {
      const draftQueue = status === "draft";
      const list = await rows<OfficeRow>(
        tx,
        sql`
        SELECT s.id,s.name,s.status,r.updated_at,r.id AS report_id,t.number AS next_number,
          NULL AS previous_report,NULL AS latest_report,NULL AS first_number,NULL AS review_status,
          CASE WHEN r.status='DRAFT' THEN 'draft' ELSE 'complete' END AS report_status,0 AS overdue
        FROM game_reports r JOIN game_states s ON s.id=r.state_id JOIN game_turns t ON t.id=r.turn_id
        WHERE ${
          draftQueue
            ? sql`r.status='DRAFT' AND s.status='ACTIVE'`
            : sql`r.status='COMPLETED' AND NOT EXISTS (SELECT 1 FROM game_report_reviews n WHERE n.report_id=r.id)`
        }
          AND (${q}='' OR instr(${foldedName(sql`s.name`)},${q.toLowerCase()})>0)
        ORDER BY r.updated_at DESC,r.id LIMIT 41 OFFSET ${offset}`,
      );
      return {
        list,
        available,
        selected: null,
        reports,
        economy,
        sort: "activity" as const,
        direction: "DESC",
        canEnroll: false,
        reviewQueue,
      };
    }
    const owner = !forReports ? value(query.owner).toLowerCase() : "";
    const stateStatus = forReports ? "" : value(query.status, 20);
    const sortKey = value(query.sort) as RegistrySort;
    const sort =
      Object.hasOwn(registrySorts, sortKey) &&
      (economy || sortKey === "activity")
        ? sortKey
        : "name";
    const column = sort === "activity" ? "updated_at" : sort;
    const direction =
      value(query.dir) === "asc" ||
      (sort === "name" && value(query.dir) !== "desc")
        ? "ASC"
        : "DESC";
    const list = await rows<OfficeRow>(
      tx,
      sql`
      WITH items AS (${officeItems(actor, selected, forReports)})
      SELECT * FROM items WHERE
        (${q}='' OR instr(${foldedName(sql`name`)},${q.toLowerCase()})>0)
        AND (${owner}='' OR instr(lower(owner),${owner})>0)
        AND (${stateStatus}='' OR status=${stateStatus})
        AND ${reportFilter(status)}
        AND ${reports && value(query.debt) === "yes" ? sql`overdue>0` : reports && value(query.debt) === "no" ? sql`overdue=0` : sql`1`}
      ORDER BY ${sql.identifier(column)} ${sql.raw(direction)} NULLS LAST,name,id LIMIT 41 OFFSET ${offset}
    `,
    );
    return {
      list,
      available,
      selected,
      reports,
      economy,
      sort,
      direction,
      canEnroll: forReports && allows(actor, "reports.correct"),
      reviewQueue,
    };
  }, "read");
}

const queuePageSize = 10;

async function readWorkQueue(
  tx: Executor,
  actor: Account,
  turn: Period | null,
  query: QueueQuery,
) {
  const sections: QueueType[] = [];
  const sources: ReturnType<typeof sql>[] = [];
  if (allows(actor, "orders.read.all")) {
    sections.push("order");
    sources.push(sql`SELECT 'order' AS kind,o.status,o.id AS item_id,s.id AS state_id,s.name AS state_name,
      r.title,t.id AS turn_id,t.number AS turn,coalesce(u.login,u.name) AS assignee,o.submitted_at AS occurred
      FROM game_orders o
      JOIN game_order_revisions r ON r.order_id=o.id AND r.revision=o.revision
      JOIN game_states s ON s.id=o.state_id JOIN game_turns t ON t.id=o.turn_id
      LEFT JOIN users u ON u.id=o.assignee_id WHERE o.status IN ('SUBMITTED','REVIEW')`);
  }
  if (canReviewReports(actor)) {
    sections.push("report");
    sources.push(sql`SELECT 'report' AS kind,CASE WHEN n.id IS NULL THEN 'unreviewed' ELSE 'attention' END AS status,
      r.id AS item_id,s.id AS state_id,s.name AS state_name,'Отчёт за ход ' || t.number AS title,
      t.id AS turn_id,t.number AS turn,NULL AS assignee,coalesce(n.created_at,r.submitted_at) AS occurred
      FROM game_reports r JOIN game_states s ON s.id=r.state_id JOIN game_turns t ON t.id=r.turn_id
      LEFT JOIN game_report_reviews n ON n.id=(SELECT id FROM game_report_reviews WHERE report_id=r.id ORDER BY created_at DESC,rowid DESC LIMIT 1)
      WHERE r.status='COMPLETED' AND (n.id IS NULL OR n.status='ATTENTION')`);
    if (turn)
      sources.push(sql`SELECT 'report','overdue',s.id,s.id,s.name,
      'Задолженность по отчётности',t.id,t.number,NULL,t.ends_at
      FROM (${officeItems(actor, turn, true)}) s JOIN game_turns t ON t.number=s.next_number
      WHERE s.status='ACTIVE' AND s.overdue>0`);
  }
  if (allows(actor, "state.read.all")) {
    sections.push("state");
    sources.push(sql`SELECT 'state','DRAFT',id,id,name,'Активация государства',NULL,NULL,NULL,updated_at
      FROM game_states WHERE status='DRAFT'`);
  }
  const filters = {
    ...query,
    queueType:
      query.queueType && sections.includes(query.queueType)
        ? query.queueType
        : undefined,
  };
  if (!sources.length)
    return {
      sections,
      filters,
      items: [],
      total: 0,
      page: 1,
      pageSize: queuePageSize,
      turns: [],
      counts: {} as Partial<Record<QueueItem["status"], number>>,
    };
  const source = sql.join(sources, sql` UNION ALL `);
  const chosen = sql`SELECT * FROM work WHERE
    ${filters.queueType ? sql`kind=${filters.queueType}` : sql`1`}
    AND ${filters.queueStatus ? sql`status=${filters.queueStatus}` : sql`1`}
    AND ${filters.queueTurn ? sql`turn_id=${filters.queueTurn}` : sql`1`}
    AND ${containsFolded(sql`state_name`, filters.queueState ?? "")}`;
  const totals = await rows<{
    status: QueueItem["status"];
    count: number;
    filtered: number;
  }>(
    tx,
    sql`
    WITH work AS (${source}), filtered AS (${chosen})
    SELECT status,count(*) AS count,(SELECT count(*) FROM filtered) AS filtered FROM work GROUP BY status`,
  );
  const total = totals[0]?.filtered ?? 0;
  const page = Math.min(
    filters.queuePage,
    Math.max(1, Math.ceil(total / queuePageSize)),
  );
  const items = total
    ? await rows<QueueItem>(
        tx,
        sql`
    WITH work AS (${source}) ${chosen}
    ORDER BY occurred DESC,kind,status,item_id LIMIT ${queuePageSize} OFFSET ${(page - 1) * queuePageSize}`,
      )
    : [];
  const turns =
    sections.includes("report") || sections.includes("order")
      ? await periods(tx)
      : [];
  if (filters.queueTurn && !turns.some(({ id }) => id === filters.queueTurn)) {
    const chosenTurn = await periodById(tx, filters.queueTurn, turns);
    if (chosenTurn) turns.push(chosenTurn);
  }
  return {
    sections,
    filters,
    items,
    total,
    page,
    pageSize: queuePageSize,
    turns,
    counts: Object.fromEntries(
      totals.map(({ status, count }) => [status, count]),
    ) as Partial<Record<QueueItem["status"], number>>,
  };
}

export async function readOfficeOverview(actorId: string, query?: OfficeQuery) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (!actor) return null;
    const registry = canUseRegistry(actor);
    const reports = canReviewReports(actor);
    const users = allows(actor, "users.read") || allows(actor, "users.manage");
    // One snapshot and one round trip for independent dashboard counters.
    const [summary] = await rows<
      Period & {
        paused_at: string | null;
        active: number;
        pending: number | null;
        players: number | null;
        unread: number | null;
        openDrafts: number | null;
      }
    >(
      tx,
      sql`
      SELECT t.id,t.number,t.status,t.starts_at,t.ends_at,c.paused_at,
      ${registry ? sql`(SELECT count(*) FROM game_states WHERE status='ACTIVE')` : sql`NULL`} AS active,
      ${registry && allows(actor, "state.read.all") ? sql`(SELECT count(*) FROM game_states WHERE status='DRAFT')` : sql`NULL`} AS pending,
      ${users ? sql`(SELECT count(*) FROM game_user_roles WHERE role_id='PLAYER')` : sql`NULL`} AS players,
      ${
        reports
          ? sql`(SELECT count(*) FROM game_reports r WHERE r.status='COMPLETED'
          AND NOT EXISTS (SELECT 1 FROM game_report_reviews n WHERE n.report_id=r.id))`
          : sql`NULL`
      } AS unread,
      ${
        reports
          ? sql`(SELECT count(*) FROM game_reports r JOIN game_states s ON s.id=r.state_id
          WHERE r.status='DRAFT' AND s.status='ACTIVE')`
          : sql`NULL`
      } AS openDrafts
      FROM (SELECT 1) LEFT JOIN game_turns t ON t.status='ACTIVE' LEFT JOIN game_calendar c ON c.id=1`,
    );
    const {
      active,
      pending,
      players: playerCount,
      unread,
      openDrafts,
      ...period
    } = summary;
    const turn = period.id ? period : null;
    const states = registry ? { active, pending } : null;
    const reporting =
      reports && turn
        ? (
            await rows<{
              complete: number;
              draft: number;
              new: number;
              outside: number;
              overdue: number;
              unreviewed: number;
            }>(
              tx,
              sql`
      WITH items AS (${officeItems(actor, turn, true)})
      SELECT count(*) FILTER(WHERE report_status='complete' AND overdue=0) AS complete,
        count(*) FILTER(WHERE report_status='draft' AND overdue=0) AS draft,
        count(*) FILTER(WHERE report_status='new' AND overdue=0) AS new,
        count(*) FILTER(WHERE report_status='outside') AS outside,
        count(*) FILTER(WHERE overdue>0) AS overdue,
        count(*) FILTER(WHERE report_status='complete' AND review_status IS NULL) AS unreviewed
      FROM items WHERE status='ACTIVE'`,
            )
          )[0]
        : null;
    return {
      states,
      playerCount,
      reporting,
      turn,
      unread,
      openDrafts,
      queue:
        query &&
        (await readWorkQueue(tx, actor, turn, queueFilters.parse(query))),
    };
  }, "read");
}

export const reviewCommand = z.strictObject({
  expected: z.uuid().nullable(),
  status: z.enum(["SEEN", "ATTENTION"]),
  comment: z.string().trim().max(2000),
});

export async function recordReportReview(
  actorId: string,
  reportId: string,
  input: unknown,
) {
  const data = reviewCommand.parse(input);
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    requirePermission(actor, "reports.read.all");
    requirePermission(actor, "reports.review");
    const [report] = await rows<{
      state_id: string;
      turn_id: string;
      number: number;
    }>(
      tx,
      sql`
      SELECT r.state_id,r.turn_id,t.number FROM game_reports r JOIN game_turns t ON t.id=r.turn_id
      WHERE r.id=${reportId} AND r.status='COMPLETED'`,
    );
    if (!report) throw new RequestError(400, "Завершённый отчёт не найден.");
    const [previous] = await rows<Note>(
      tx,
      sql`SELECT id,status,comment FROM game_report_reviews WHERE report_id=${reportId}
      ORDER BY created_at DESC,rowid DESC LIMIT 1`,
    );
    if (previous?.status === data.status && previous.comment === data.comment)
      return { id: previous.id };
    if ((previous?.id ?? null) !== data.expected)
      throw new RequestError(
        409,
        "Конфликт: отметка изменилась. Обновите страницу.",
      );
    const id = randomUUID();
    await tx.execute(sql`INSERT INTO game_report_reviews(id,report_id,reviewer_id,status,comment,created_at)
      VALUES(${id},${reportId},${actorId},${data.status},${data.comment},${now})`);
    await audit(
      tx,
      actorId,
      previous ? "report.review.update" : "report.review",
      report.state_id,
      {
        reportId,
        turnId: report.turn_id,
        turn: report.number,
        before: previous?.status ?? null,
        after: data.status,
      },
    );
    return { id };
  });
}

async function reviews(tx: Executor, reportId: string) {
  return rows<Note>(
    tx,
    sql`SELECT n.id,coalesce(u.login,u.name) AS reviewer,n.status,n.comment,n.created_at
    FROM game_report_reviews n JOIN users u ON u.id=n.reviewer_id WHERE report_id=${reportId}
    ORDER BY n.created_at DESC,n.rowid DESC LIMIT 40`,
  );
}

export async function readAdjudication(actorId: string, reportId: string) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (!canReviewReports(actor)) return null;
    const [report] = await rows<
      GameReport & {
        state_name: string;
        author: string;
        number: number;
        previous: string | null;
        next: string | null;
      }
    >(
      tx,
      sql`
      SELECT r.*,s.name AS state_name,coalesce(u.login,u.name) AS author,t.number,
        (SELECT older.id FROM game_reports older JOIN game_turns q ON q.id=older.turn_id
          WHERE older.state_id=r.state_id AND q.number<t.number ORDER BY q.number DESC LIMIT 1) AS previous,
        (SELECT newer.id FROM game_reports newer JOIN game_turns q ON q.id=newer.turn_id
          WHERE newer.state_id=r.state_id AND q.number>t.number ORDER BY q.number LIMIT 1) AS next
      FROM game_reports r JOIN game_states s ON s.id=r.state_id JOIN game_turns t ON t.id=r.turn_id
      JOIN users u ON u.id=r.author_id WHERE r.id=${reportId} AND t.status!='PLANNED'`,
    );
    if (!report) return null;
    return { report, notes: await reviews(tx, reportId) };
  }, "read");
}

export async function readStateOffice(
  actorId: string,
  id: string,
  offset: number,
  section = "overview",
) {
  return transaction(async (tx) => {
    const actor = await loadAccount(actorId, tx);
    if (!actor) return null;
    const state = await findState(id, actor, tx);
    if (!state || !canReadRegistryState(actor, state.status)) return null;
    const members = await rows<{
      id: string;
      handle: string;
      access: "OWNER" | "MANAGER";
    }>(
      tx,
      sql`
      SELECT u.id,coalesce(u.login,u.name) AS handle,m.access FROM game_state_members m JOIN users u ON u.id=m.user_id
      WHERE m.state_id=${id} ORDER BY m.access DESC,handle`,
    );
    const showReports = canReviewReports(actor);
    const showEconomy = allows(actor, "economy.read.all");
    const history =
      showReports && section === "reports"
        ? await rows<{
            id: string;
            turn_id: string;
            number: number;
            status: string;
            submitted_at: string | null;
            review_status: ReviewStatus | null;
          }>(
            tx,
            sql`
      SELECT r.id,r.turn_id,t.number,r.status,r.submitted_at,n.status AS review_status FROM game_reports r
      JOIN game_turns t ON t.id=r.turn_id LEFT JOIN game_report_reviews n ON n.id=(
        SELECT id FROM game_report_reviews WHERE report_id=r.id ORDER BY created_at DESC,rowid DESC LIMIT 1)
      WHERE r.state_id=${id} ORDER BY t.number DESC LIMIT 21 OFFSET ${offset}`,
          )
        : null;
    const economy =
      showEconomy && section === "economy"
        ? ((
            await rows<
              EconomySlice & {
                domain_data: string;
                vassal_data: string;
                expenses: number | null;
                income: number | null;
              }
            >(
              tx,
              sql`
      SELECT ${economyFields(true)},json(e.domain) AS domain_data,json(e.vassals) AS vassal_data,
        json_extract(l.report_result,'$.totals.expenses') AS expenses,json_extract(l.report_result,'$.totals.income') AS income
      FROM game_state_economies e LEFT JOIN game_state_turn_progress p ON p.state_id=e.state_id
      LEFT JOIN game_reports l ON l.state_id=e.state_id AND l.turn_id=p.last_completed_turn_id
      WHERE e.state_id=${id}`,
            )
          )[0] ?? null)
        : null;
    const current =
      (
        await rows<Period>(
          tx,
          sql`SELECT id,number,status,starts_at,ends_at FROM game_turns WHERE status='ACTIVE'`,
        )
      )[0] ?? null;
    const reporting = showReports
      ? ((
          await rows<OfficeRow>(
            tx,
            sql`SELECT * FROM (${officeItems(actor, current, false)}) WHERE id=${id}`,
          )
        )[0] ?? null)
      : null;
    return {
      actor,
      state,
      members,
      history,
      economy,
      current,
      reporting,
      showReports,
      showEconomy,
    };
  }, "read");
}
