"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { gameRequest } from "@/components/GameForms";
import { EconomyPanel } from "@/components/economy/EconomyPanel";
import { TreasuryPanel } from "@/components/economy/TreasuryPanel";
import { number } from "@/components/economy/Fields";
import {
  previewReport,
  previewModifiedReport,
  reportInput,
  withReportBaseline,
} from "@/domain/game-reports";
import type { StateEconomyInput } from "@/domain/economy/types";
import { ModifierImpact } from "./ModifierImpact";
import type { ModifierContext } from "@/domain/economy/modifiers";
import type { GameReport } from "@/server/game-reports";
import "@/components/economy/economy.css";
import "./reports.css";

export const reportSections = [
  ["overview", "Сводка"],
  ["domain", "Домен"],
  ["vassals", "Вассалы"],
  ["orders", "Приказы и реформы"],
  ["finance", "Финансы"],
  ["review", "Итоговая проверка"],
] as const;
type Section = (typeof reportSections)[number][0];

const normal = (input: StateEconomyInput) =>
  reportInput.parse(JSON.parse(JSON.stringify(input)));
const encode = (input: StateEconomyInput) => JSON.stringify(input);

export function ReportAction({
  stateId,
  turnId,
  action = "create",
}: {
  stateId: string;
  turnId: string;
  action?: "create" | "enroll";
}) {
  const router = useRouter();
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    if (submitting.current) return;
    submitting.current = true;
    setError("");
    setBusy(true);
    try {
      await gameRequest(`/api/states/${stateId}/reports`, "POST", {
        action,
        turnId,
      });
      router.refresh();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Операция недоступна.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => void send()}
      >
        {busy
          ? "Сохраняется…"
          : action === "create"
            ? "Начать отчёт"
            : "Установить отправной ход"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Delta({
  label,
  before,
  after,
}: {
  label: string;
  before: number;
  after: number | null;
}) {
  const delta = after === null ? 0 : after - before;
  return (
    <div className="report-delta">
      <span>{label}</span>
      <strong>
        {number(before)} → {number(after)}
      </strong>
      {after !== null && (
        <small
          className={
            delta > 0
              ? "economy-positive"
              : delta < 0
                ? "economy-negative"
                : "muted"
          }
        >
          {delta > 0 ? "↑ +" : delta < 0 ? "↓ " : ""}
          {number(delta)}
          {before > 0 &&
            label !== "Казна" &&
            ` (${new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 2 }).format(delta / before)})`}
        </small>
      )}
    </div>
  );
}

export function ReportForecast({
  result,
  baseline,
  fixed = false,
}: {
  result: ReturnType<typeof previewReport>;
  baseline: StateEconomyInput;
  fixed?: boolean;
}) {
  return (
    <div className="report-forecast">
      <p className="report-label">
        {fixed ? "Зафиксированный итог" : "Прогноз после хода"}
      </p>
      <Delta
        label="Казна"
        before={baseline.treasury.opening}
        after={result.totals?.closing ?? null}
      />
      <Delta
        label="Домен · население"
        before={baseline.domain.population}
        after={result.domain.result ? result.domain.nextPopulation : null}
      />
      <Delta
        label="Вассалы · население"
        before={baseline.vassals.population}
        after={result.vassals.result ? result.vassals.nextPopulation : null}
      />
      <dl className="report-ledger">
        <div>
          <dt>Налоги</dt>
          <dd>
            {result.totals
              ? number(
                  (result.domain.result?.tax ?? 0) +
                    (result.vassals.result?.tax ?? 0),
                )
              : "—"}
          </dd>
        </div>
        <div>
          <dt>Прочие поступления</dt>
          <dd>{number(result.receipts)}</dd>
        </div>
        <div>
          <dt>Расходы на приказы</dt>
          <dd>{number(result.ordersTotal)}</dd>
        </div>
        <div>
          <dt>Прочие расходы</dt>
          <dd>{number(result.miscellaneous)}</dd>
        </div>
        <div>
          <dt>Чистый результат</dt>
          <dd>{number(result.totals?.net)}</dd>
        </div>
      </dl>
      <details className="report-explainer">
        <summary>Из чего складывается налог</summary>
        <p>Текущее население × доходность на жителя × доля сюзерена.</p>
        <p>
          Домен · {number(result.domain.result?.tax)}. Вассалы ·{" "}
          {number(result.vassals.result?.tax)}.
        </p>
        <Link href="/catalog?q=Экономическая%20система">
          Экономическая система в энциклопедии
        </Link>
      </details>
    </div>
  );
}

export function ReportEditor({
  initial,
  actorId,
  editable,
  historyPath,
  modifiers,
}: {
  initial: GameReport;
  actorId: string;
  editable: boolean;
  historyPath: string;
  modifiers: ModifierContext;
}) {
  const router = useRouter();
  const [report, setReport] = useState(initial);
  const [context, setContext] = useState(modifiers);
  const contextRef = useRef(modifiers);
  const [modifierNotice, setModifierNotice] = useState(
    initial.status === "DRAFT" &&
      initial.modifier_revision !== modifiers.revision
      ? "С момента сохранения набор модификаторов или правил изменился. Проверьте расчёт."
      : "",
  );
  const [input, setInput] = useState(() => normal(initial.report_input));
  const [section, setSection] = useState<Section>("overview");
  const [hydrated, setHydrated] = useState(false);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [durable, setDurable] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(false);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 851px)");
    const update = () => setSummaryOpen(wide.matches);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, []);
  const cache = `faenwald:report:${actorId}:${report.state_id}:${report.turn_id}:${report.version}`;
  const editing = editable && report.status === "DRAFT";
  const dirty = encode(input) !== encode(report.report_input);
  const preview = useMemo(
    () => previewModifiedReport(input, context),
    [input, context],
  );
  const forecast = report.report_result ?? preview.result;
  const snapshot = report.report_result?.modifiers;
  const impact = (
    <ModifierImpact
      context={snapshot?.context ?? context}
      changes={snapshot?.changes ?? preview.impact.changes}
      baseline={snapshot?.baselineTotals ?? preview.baselineTotals}
      actual={forecast.totals}
    />
  );
  const endpoint = `/api/states/${report.state_id}/reports`;
  const contextPath = endpoint + "?turn=" + report.turn_id;

  function acceptContext(next: ModifierContext) {
    const current = contextRef.current;
    if (next.revision === current.revision) return;
    const previous = new Map(
      current.effects.map((effect) => [effect.id, effect]),
    );
    const names = new Set<string>();
    for (const effect of next.effects) {
      const earlier = previous.get(effect.id);
      if (
        !earlier ||
        earlier.version !== effect.version ||
        earlier.rule?.version !== effect.rule?.version
      )
        names.add(effect.name ?? effect.metric);
      previous.delete(effect.id);
    }
    for (const effect of previous.values())
      names.add(effect.name ?? effect.metric);
    contextRef.current = next;
    setConfirm(false);
    setContext(next);
    setModifierNotice(
      "Модификаторы или правила обновились. Проверьте итог и подтвердите сдачу снова." +
        (names.size ? " Изменения: " + [...names].join(", ") + "." : ""),
    );
  }

  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(contextPath, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (response.ok && !controller.signal.aborted)
          acceptContext(await response.json());
      } catch {
        // A network failure leaves the current preview; the server checks on write.
      }
    }
    const timer = window.setInterval(() => {
      if (!document.hidden && !submitting.current) void refresh();
    }, 20_000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [contextPath, editing]);
  const pending =
    forecast.issues.length +
    forecast.domain.issues.length +
    forecast.vassals.issues.length;

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const selected = reportSections.find(([key]) => key === hash);
    if (selected) setSection(selected[0]);
    if (editing) {
      try {
        const saved = localStorage.getItem(cache);
        if (saved) {
          const decoded = reportInput.safeParse(JSON.parse(saved));
          if (decoded.success) {
            setInput(withReportBaseline(decoded.data, initial.report_baseline));
            setMessage("Восстановлен локальный черновик.");
          }
        }
      } catch {
        setDurable(false);
      }
    }
    setHydrated(true);
    // Initial restore only. A successful save updates the in-memory baseline.
  }, [initial, editing, cache]);

  useEffect(() => {
    if (!hydrated || !editing) return;
    try {
      if (dirty) localStorage.setItem(cache, encode(input));
      else localStorage.removeItem(cache);
    } catch {
      setDurable(false);
    }
  }, [cache, dirty, editing, hydrated, input]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const leave = (event: MouseEvent) => {
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        link.target
      )
        return;
      if (durable && !link.closest(".player-context")) return;
      if (
        !window.confirm(
          durable
            ? "Отчёт сохранён только на этом устройстве. Переключить государство?"
            : "Есть несохранённые данные отчёта. Покинуть страницу?",
        )
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    if (!durable) window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty, durable, editing]);

  function select(key: Section) {
    setSection(key);
    window.history.replaceState(null, "", "#" + key);
  }

  async function persist(action: "save" | "submit") {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated: GameReport = await gameRequest(endpoint, "POST", {
        action,
        turnId: report.turn_id,
        version: report.version,
        modifierRevision: context.revision,
        input,
        ...(action === "submit" ? { confirmed: true } : {}),
      });
      try {
        localStorage.removeItem(cache);
      } catch {
        setDurable(false);
      }
      setReport(updated);
      setInput(normal(updated.report_input));
      setConfirm(false);
      setModifierNotice("");
      setMessage(
        action === "submit"
          ? "Отчёт завершён. Итоги зафиксированы."
          : "Черновик сохранён на сервере.",
      );
      if (action === "submit") {
        select("overview");
        router.refresh();
      }
    } catch (failure) {
      if (
        failure instanceof Error &&
        failure.message.startsWith(
          "Игровые модификаторы или правила изменились",
        )
      ) {
        setConfirm(false);
        try {
          const response = await fetch(contextPath, { cache: "no-store" });
          if (response.ok) acceptContext(await response.json());
        } catch {
          /* The warning below remains visible. */
        }
      }
      setError(
        failure instanceof Error
          ? failure.message
          : "Не удалось связаться с сервером.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const panels = {
    domain: (
      <EconomyPanel
        title="Домен"
        input={input.domain}
        result={forecast.domain}
        share={1}
        lockedPopulation
        change={(patch) => {
          setConfirm(false);
          setInput({ ...input, domain: { ...input.domain, ...patch } });
        }}
      />
    ),
    vassals: (
      <EconomyPanel
        title="Вассалы"
        input={input.vassals}
        result={forecast.vassals}
        share={input.vassals.share}
        lockedPopulation
        change={(patch) => {
          setConfirm(false);
          setInput({ ...input, vassals: { ...input.vassals, ...patch } });
        }}
        changeShare={(share) => {
          setConfirm(false);
          setInput({ ...input, vassals: { ...input.vassals, share } });
        }}
      />
    ),
  };
  return (
    <div className="report-workspace state-economy">
      <nav aria-label="Разделы отчёта" className="report-nav">
        {reportSections.map(([key, title]) => (
          <button
            key={key}
            type="button"
            aria-pressed={section === key}
            onClick={() => select(key)}
          >
            {title}
          </button>
        ))}
      </nav>
      <div className="report-main">
        <div className="report-toolbar">
          <p role="status">
            {message ||
              (editing && dirty
                ? durable
                  ? "Черновик на этом устройстве"
                  : "Изменения только в этой вкладке"
                : `Сохранено · ${new Date(report.updated_at).toLocaleString("ru-RU")}`)}
          </p>
          {editing && (
            <button
              type="button"
              disabled={
                busy ||
                (!dirty && report.modifier_revision === context.revision)
              }
              onClick={() => void persist("save")}
            >
              <ActionIcon name="save" />
              Сохранить черновик
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="report-error">
            {error}
          </p>
        )}
        {modifierNotice && (
          <p role="status" className="report-error">
            {modifierNotice}
          </p>
        )}
        <fieldset disabled={!editing || busy} className="report-fields">
          {section === "overview" && (
            <section className="report-folio">
              <h2>
                {report.status === "COMPLETED"
                  ? "Итоговая ведомость"
                  : "Сводка отчёта"}
              </h2>
              <p>
                Модель экономики · {report.model_version}. Редакция ·{" "}
                {report.version}.
              </p>
              <ReportForecast
                result={forecast}
                baseline={report.report_baseline}
                fixed={report.status === "COMPLETED"}
              />
              {(editing || snapshot) && impact}
              {report.status === "COMPLETED" && (
                <details className="report-explainer">
                  <summary>Операции и приказы</summary>
                  {forecast.orders
                    .filter((order) => order.count > 0)
                    .map((order) => (
                      <p key={order.id}>
                        {order.title} × {order.count} · {number(order.total)}
                      </p>
                    ))}
                  {(["receipts", "expenses"] as const).map((kind) => (
                    <section key={kind}>
                      <h3>
                        {kind === "receipts"
                          ? "Прочие поступления"
                          : "Прочие расходы"}
                      </h3>
                      {input.treasury[kind].length ? (
                        input.treasury[kind].map((row, i) => (
                          <p key={i}>
                            {row.name} · {number(row.amount)}
                          </p>
                        ))
                      ) : (
                        <p>Операций нет.</p>
                      )}
                    </section>
                  ))}
                </details>
              )}
            </section>
          )}
          {(section === "domain" || section === "vassals") && panels[section]}
          {(section === "orders" || section === "finance") && (
            <TreasuryPanel
              view={section}
              input={input.treasury}
              result={forecast}
              change={(patch) => {
                setConfirm(false);
                setInput({
                  ...input,
                  treasury: { ...input.treasury, ...patch },
                });
              }}
            />
          )}
        </fieldset>
        {section === "review" && (
          <section className="report-folio">
            <h2>Итоговая проверка</h2>
            <ReportForecast
              result={forecast}
              baseline={report.report_baseline}
              fixed={!editing}
            />
            {(editing || snapshot) && impact}
            {(["domain", "vassals", "finance"] as const).map((key) => {
              const issues =
                key === "finance" ? forecast.issues : forecast[key].issues;
              return (
                <div className="report-check" key={key}>
                  <button type="button" onClick={() => select(key)}>
                    {key === "domain"
                      ? "Домен"
                      : key === "vassals"
                        ? "Вассалы"
                        : "Финансы"}
                  </button>
                  {issues.length ? (
                    <ul role="list">
                      {issues.map((issue, i) => (
                        <li key={i}>
                          {issue.message}
                          {(issue.field.startsWith("price.") ||
                            issue.field.startsWith("counts.") ||
                            issue.field === "orders") && (
                            <button
                              type="button"
                              onClick={() => select("orders")}
                            >
                              К приказам
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span>Готово</span>
                  )}
                </div>
              );
            })}
            {editing && (
              <button
                className="primary"
                type="button"
                disabled={!forecast.totals || busy}
                onClick={() => setConfirm(true)}
              >
                Проверить и сдать
              </button>
            )}
            {confirm && (
              <div
                role="group"
                aria-label="Подтверждение сдачи"
                className="report-confirm"
              >
                <p>
                  Подтвердите сдачу этого отчёта. Показатели будут зафиксированы
                  в истории государства.
                </p>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !forecast.totals}
                  onClick={() => void persist("submit")}
                >
                  Подтвердить сдачу
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                >
                  Продолжить редактирование
                </button>
              </div>
            )}
          </section>
        )}
        {report.status === "COMPLETED" && (
          <div className="game-actions">
            <Link href={historyPath}>История отчётности</Link>
            <Link href={historyPath.replace("/reports", "?module=reports")}>
              Доступные отчёты
            </Link>
          </div>
        )}
      </div>
      <aside className="report-side">
        <details
          open={summaryOpen}
          onToggle={(event) => setSummaryOpen(event.currentTarget.open)}
        >
          <summary>
            Сводка хода {pending > 0 && `· замечаний ${pending}`}
          </summary>
          <ReportForecast
            result={forecast}
            baseline={report.report_baseline}
            fixed={report.status === "COMPLETED"}
          />
          {pending > 0 && (
            <button type="button" onClick={() => select("review")}>
              Перейти к замечаниям
            </button>
          )}
        </details>
      </aside>
    </div>
  );
}
