"use client";

import Link from "next/link";
import { useState } from "react";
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
        <dl className="economy-metrics">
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
        </dl>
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
}: {
  title: string;
  links: Record<string, string>;
}) {
  const [section, setSection] =
    useState<(typeof sections)[number][0]>("overview");
  const [input, setInput] = useState(INITIAL_ECONOMY);
  const result = calculateState(input);
  return (
    <div className="state-economy">
      <div className="economy-heading">
        <div>
          <p className="economy-kicker">ГОСУДАРСТВЕННАЯ КАНЦЕЛЯРИЯ</p>
          <h1>{title}</h1>
          <p>Расчёт экономики, общественных укладов и казны за один ход.</p>
        </div>
        <div className="economy-heading-actions">
          <small>Расчёт в этой вкладке браузера</small>
          <button type="button" onClick={() => setInput(INITIAL_ECONOMY)}>
            Сбросить параметры
          </button>
        </div>
      </div>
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
        <div className="economy-columns">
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
        </div>
      </div>
      <div hidden={section !== "society"} id="economy-society">
        <Society result={result} links={links} />
      </div>
      <div hidden={section !== "treasury"} id="economy-treasury">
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
      </div>
    </div>
  );
}
