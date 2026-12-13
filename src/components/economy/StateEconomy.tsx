"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import { MetricStrip } from "../ui/Workspace";
import { stateEconomySchema } from "@/domain/game-states";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { gameRequest } from "@/components/GameForms";
import {
  applyModifiers,
  type ModifierContext,
} from "@/domain/economy/modifiers";
import { ModifierImpact } from "@/components/reports/ModifierImpact";
import type { StateEconomyInput } from "@/domain/economy/types";
import {
  calculateState,
  type EconomyResult,
  type StateResult,
} from "@/domain/economy/calculate";
import {
  INITIAL_ECONOMY,
  SOCIAL_ORDERS,
  STRATEGIES,
  TIERS,
} from "@/domain/economy/constants";
import type { Strategy } from "@/domain/economy/types";
import { EconomyPanel } from "./EconomyPanel";
import { Issues, Metric, number } from "./Fields";
import { TreasuryPanel } from "./TreasuryPanel";
import "./economy.css";

const sections = [
  ["overview", "Сводка государства"],
  ["economy", "Экономика"],
  ["society", "Общественные уклады"],
  ["treasury", "Приказы и казна"],
] as const;

function CurrentOrder({
  title,
  economy,
}: {
  title: string;
  economy: EconomyResult;
}) {
  const order = economy.result?.order;
  return (
    <article className="economy-card economy-current">
      <h3>{title}</h3>
      {order ? (
        <>
          <strong>{SOCIAL_ORDERS[order.strategy][order.tier - 1].title}</strong>
          <p>
            {STRATEGIES[order.strategy]} · тир {TIERS[order.tier - 1]}
          </p>
        </>
      ) : (
        <p className="economy-negative">
          × Уклад недоступен. Проверьте экономику.
        </p>
      )}
    </article>
  );
}

function Summary({
  result,
  opening,
}: {
  result: StateResult;
  opening: number;
}) {
  const { totals, domain, vassals } = result;
  return (
    <div className="economy-stack">
      <section
        className="economy-card economy-summary"
        aria-label="Сводка государства"
      >
        <div className="economy-card-head">
          <h2>Казна после хода</h2>
          <span
            className={totals ? "economy-positive" : "economy-negative"}
            role="status"
          >
            {totals ? "✓ Расчёт готов" : "× Расчёт заблокирован"}
          </span>
        </div>
        <strong
          className={
            totals && totals.closing < 0
              ? "economy-negative economy-balance"
              : "economy-balance"
          }
        >
          {number(totals?.closing)}
        </strong>
        <MetricStrip className="economy-metrics" label="Расчёт за ход">
          <Metric label="Общее население" value={result.population} />
          <Metric label="Эффективное население" value={result.effective} />
          <Metric label="Налоговый доход домена" value={domain.result?.tax} />
          <Metric
            label="Налоговый доход вассалов"
            value={vassals.result?.tax}
          />
          <Metric label="Совокупные поступления" value={totals?.income} />
          <Metric label="Совокупные расходы" value={totals?.expenses} />
          <Metric label="Чистый доход" value={totals?.net} signed />
          <Metric label="Казна до хода" value={opening} signed />
        </MetricStrip>
        {!totals && (
          <>
            {domain.issues.length > 0 && (
              <div>
                <strong>Домен</strong>
                <Issues issues={domain.issues} />
              </div>
            )}
            {vassals.issues.length > 0 && (
              <div>
                <strong>Вассалы</strong>
                <Issues issues={vassals.issues} />
              </div>
            )}
            <Issues issues={result.issues} />
          </>
        )}
        <details className="economy-details">
          <summary>Как рассчитана казна</summary>
          <p>
            Поступления = налог домена ({number(domain.result?.tax)}) + налог
            вассалов ({number(vassals.result?.tax)}) + прочие поступления (
            {number(result.receipts)}).
          </p>
          <p>
            Расходы = приказы ({number(result.ordersTotal)}) + прочие расходы (
            {number(result.miscellaneous)}).
          </p>
          <p>
            Чистый доход = поступления − приказы − прочие расходы ={" "}
            {number(totals?.net)}.
          </p>
          <p>
            Казна после хода = {number(opening)} + ({number(totals?.net)}) ={" "}
            {number(totals?.closing)}.
          </p>
        </details>
      </section>
      <div className="economy-columns">
        <CurrentOrder title="Уклад домена" economy={domain} />
        <CurrentOrder title="Уклад вассалов" economy={vassals} />
      </div>
    </div>
  );
}

function Society({
  result,
  links,
}: {
  result: StateResult;
  links: Record<string, string>;
}) {
  return (
    <section aria-label="Общественные уклады" className="economy-stack">
      <div className="economy-columns">
        <CurrentOrder title="Уклад домена" economy={result.domain} />
        <CurrentOrder title="Уклад вассалов" economy={result.vassals} />
      </div>
      <p className="economy-society-note">
        Малые эффекты из справочника предложены для обсуждения и не участвуют в
        расчётах.
      </p>
      <div className="economy-trees">
        {(Object.keys(STRATEGIES) as Strategy[]).map((strategy) => (
          <section
            key={strategy}
            className={`economy-tree economy-tree-${strategy}`}
          >
            <h2>{STRATEGIES[strategy]}</h2>
            <ol>
              {SOCIAL_ORDERS[strategy].map(
                ({ tier, title, description, effect }) => {
                  const domain = result.domain.result?.order;
                  const vassals = result.vassals.result?.order;
                  const activeDomain =
                    domain?.strategy === strategy && domain.tier === tier;
                  const activeVassals =
                    vassals?.strategy === strategy && vassals.tier === tier;
                  return (
                    <li
                      key={tier}
                      className={
                        activeDomain || activeVassals
                          ? "economy-tier-active"
                          : undefined
                      }
                    >
                      <span className="economy-tier">
                        Тир {TIERS[tier - 1]}
                      </span>
                      <h3>{title}</h3>
                      {(activeDomain || activeVassals) && (
                        <div className="economy-badges">
                          {activeDomain && <span>◆ Домен</span>}
                          {activeVassals && <span>◇ Вассалы</span>}
                        </div>
                      )}
                      <p>{description}</p>
                      <small>Не утверждено · {effect}</small>
                      {links[title] && (
                        <Link href={links[title]}>Статья в вики ↗</Link>
                      )}
                    </li>
                  );
                },
              )}
            </ol>
          </section>
        ))}
      </div>
    </section>
  );
}

export function StateEconomy({
  title,
  links,
  saved,
  modifiers,
}: {
  title: string;
  links: Record<string, string>;
  modifiers?: ModifierContext;
  saved?: {
    actorId?: string;
    id: string;
    input: StateEconomyInput;
    version: number;
    editable: boolean;
  };
}) {
  const router = useRouter();
  const [section, setSection] =
    useState<(typeof sections)[number][0]>("overview");
  const [input, setInput] = useState(saved?.input ?? INITIAL_ECONOMY);
  const [baseline, setBaseline] = useState(saved);
  const [state, setState] = useState<"loaded" | "busy" | "saved" | "error">(
    "loaded",
  );
  const [error, setError] = useState("");
  const draft = JSON.stringify(input, (_, value) =>
    typeof value === "number" && !Number.isFinite(value)
      ? String(value)
      : value,
  );
  const dirty = Boolean(baseline && draft !== JSON.stringify(baseline.input));
  const cacheKey =
    baseline?.actorId && baseline.editable
      ? "faenwald:calculation:" +
        baseline.actorId +
        ":" +
        baseline.id +
        ":" +
        baseline.version
      : null;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [local, setLocal] = useState(false);
  useEffect(() => {
    if (!cacheKey) return;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const restored = stateEconomySchema.safeParse(JSON.parse(cached));
        if (restored.success) setInput(restored.data);
      }
    } catch {
      setLocal(false);
    }
    setReadyKey(cacheKey);
  }, [cacheKey]);
  useEffect(() => {
    if (!cacheKey || readyKey !== cacheKey) return;
    try {
      const store = dirty && stateEconomySchema.safeParse(input).success;
      if (store) sessionStorage.setItem(cacheKey, draft);
      else sessionStorage.removeItem(cacheKey);
      setLocal(store);
    } catch {
      setLocal(false);
    }
  }, [dirty, input, draft, cacheKey, readyKey]);
  const allowDeficit = Boolean(saved && !saved.editable);
  const baseResult = calculateState(input, allowDeficit);
  const impact = modifiers && applyModifiers(input, modifiers);
  const applied = impact?.changes.length
    ? calculateState(impact.effective, allowDeficit)
    : baseResult;
  const result = impact?.issues.length
    ? {
        ...applied,
        issues: [...applied.issues, ...impact.issues],
        totals: null,
      }
    : applied;
  const endpoint = baseline ? "/api/states/" + baseline.id + "/economy" : null;

  useEffect(() => {
    if (!dirty) return;
    const warn = () =>
      window.confirm("Есть несохранённые изменения. Покинуть страницу?");
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target ||
        link.hasAttribute("download")
      )
        return;
      const next = new URL(link.href);
      if (
        next.pathname === location.pathname &&
        next.search === location.search &&
        next.origin === location.origin
      )
        return;
      if (!warn()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  async function persist(reload: boolean) {
    if (!endpoint || !baseline || state === "busy") return;
    if (
      reload &&
      dirty &&
      !window.confirm("Загрузить сохранение и отбросить изменения?")
    )
      return;
    setState("busy");
    setError("");
    try {
      if (reload) {
        const response = await fetch(endpoint, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error ?? "Не удалось загрузить показатели.");
        setBaseline({
          ...baseline,
          input: data.input,
          version: data.version,
          editable: data.editable,
        });
        setInput(data.input);
      } else {
        const data = await gameRequest(endpoint, "PUT", {
          input,
          version: baseline.version,
        });
        setBaseline({ ...baseline, input: data.input, version: data.version });
        setInput(data.input);
        router.refresh();
      }
      if (cacheKey) {
        try {
          sessionStorage.removeItem(cacheKey);
        } catch {
          /* storage unavailable */
        }
      }
      setLocal(false);
      setState(reload ? "loaded" : "saved");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Ошибка сохранения.",
      );
      setState("error");
    }
  }
  return (
    <div className="state-economy">
      <div className="economy-heading">
        <div>
          <p className="economy-kicker">ГОСУДАРСТВЕННАЯ КАНЦЕЛЯРИЯ</p>
          {baseline ? <h2>{title}</h2> : <h1>{title}</h1>}
          <p>Расчёт экономики, общественных укладов и казны за один ход.</p>
        </div>
        <div className="economy-heading-actions">
          {baseline ? (
            <>
              <small role="status">
                {state === "busy"
                  ? "Обновление данных…"
                  : state === "error"
                    ? "Ошибка операции"
                    : dirty
                      ? "Есть несохранённые изменения"
                      : state === "saved"
                        ? "Изменения сохранены"
                        : "Данные загружены"}{" "}
                · версия {baseline.version}
              </small>
              {error && (
                <small className="error" role="alert">
                  {error}
                </small>
              )}
              <div className="game-actions">
                {baseline.editable && (
                  <button
                    className="primary"
                    type="button"
                    disabled={!dirty || !baseResult.totals || state === "busy"}
                    onClick={() => void persist(false)}
                  >
                    <ActionIcon name="save" />
                    Сохранить показатели
                  </button>
                )}
                <button
                  type="button"
                  disabled={state === "busy"}
                  onClick={() => void persist(true)}
                >
                  <ActionIcon name="reset" />
                  Загрузить сохранение
                </button>
              </div>
              {dirty && (
                <small>
                  {local
                    ? "Локальный черновик в этой вкладке. Для сброса загрузите сохранение."
                    : "Локальная копия недоступна. Перед уходом проверьте и сохраните данные."}
                </small>
              )}
              <small>Сохранение показателей не завершает ход.</small>
            </>
          ) : (
            <>
              <small>Пробный расчёт в этой вкладке браузера</small>
              <button type="button" onClick={() => setInput(INITIAL_ECONOMY)}>
                <ActionIcon name="reset" />
                Сбросить параметры
              </button>
            </>
          )}
        </div>
      </div>
      {modifiers && impact && modifiers.effects.length > 0 && (
        <div className="economy-card">
          <p>
            Предпросмотр на ход {modifiers.turn}. Сохранение обновляет базовые
            значения.
          </p>
          <ModifierImpact
            context={modifiers}
            changes={impact.changes}
            baseline={baseResult.totals}
            actual={result.totals}
          />
        </div>
      )}
      <nav
        className="economy-navigation"
        aria-label="Разделы государственной канцелярии"
      >
        {sections.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={section === key}
            aria-controls={`economy-${key}`}
            onClick={() => setSection(key)}
          >
            <ActionIcon
              name={
                key === "overview"
                  ? "chart"
                  : key === "economy"
                    ? "scales"
                    : key === "society"
                      ? "users"
                      : "scroll"
              }
            />
            {label}
          </button>
        ))}
      </nav>
      <div hidden={section !== "overview"} id="economy-overview">
        <Summary result={result} opening={input.treasury.opening} />
      </div>
      <div hidden={section !== "economy"} id="economy-economy">
        {links["Экономическая система"] && (
          <Link
            className="economy-wiki-link"
            href={links["Экономическая система"]}
          >
            Экономическая система в вики ↗
          </Link>
        )}
        <fieldset
          className="economy-columns economy-fields-wrap"
          disabled={Boolean(
            baseline && (!baseline.editable || state === "busy"),
          )}
        >
          <EconomyPanel
            title="Домен"
            input={input.domain}
            result={result.domain}
            share={1}
            change={(patch) =>
              setInput((old) => ({
                ...old,
                domain: { ...old.domain, ...patch },
              }))
            }
          />
          <EconomyPanel
            title="Вассалы"
            input={input.vassals}
            result={result.vassals}
            share={input.vassals.share}
            change={(patch) =>
              setInput((old) => ({
                ...old,
                vassals: { ...old.vassals, ...patch },
              }))
            }
            changeShare={(share) =>
              setInput((old) => ({
                ...old,
                vassals: { ...old.vassals, share },
              }))
            }
          />
        </fieldset>
      </div>
      <div hidden={section !== "society"} id="economy-society">
        <Society result={result} links={links} />
      </div>
      <div hidden={section !== "treasury"} id="economy-treasury">
        <fieldset
          className="economy-fields-wrap"
          disabled={Boolean(
            baseline && (!baseline.editable || state === "busy"),
          )}
        >
          <TreasuryPanel
            input={input.treasury}
            result={result}
            change={(patch) =>
              setInput((old) => ({
                ...old,
                treasury: { ...old.treasury, ...patch },
              }))
            }
          />
        </fieldset>
      </div>
    </div>
  );
}
