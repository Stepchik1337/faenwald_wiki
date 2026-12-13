"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import type { StateResult } from "@/domain/economy/calculate";
import type { LedgerEntry, TreasuryInput } from "@/domain/economy/types";
import { Issues, Metric, NumericField, number } from "./Fields";

function Ledger({
  title,
  nameLabel,
  entries,
  change,
  total,
}: {
  title: string;
  nameLabel: string;
  entries: LedgerEntry[];
  change: (rows: LedgerEntry[]) => void;
  total: number;
}) {
  const update = (index: number, patch: Partial<LedgerEntry>) =>
    change(
      entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
    );
  return (
    <section className="economy-card" aria-label={title}>
      <div className="economy-card-head">
        <h2>{title}</h2>
        <strong>{number(total)}</strong>
      </div>
      {entries.map((entry, index) => (
        <div className="economy-ledger-row" key={index}>
          <label className="economy-field">
            {nameLabel}
            <input
              value={entry.name}
              onChange={(e) => update(index, { name: e.currentTarget.value })}
            />
          </label>
          <NumericField
            label="Сумма"
            value={entry.amount}
            change={(n) => update(index, { amount: n ?? NaN })}
          />
          <button
            type="button"
            aria-label={`Удалить строку ${index + 1} · ${title}`}
            onClick={() => change(entries.filter((_, i) => i !== index))}
          >
            <ActionIcon name="trash" />
            Удалить
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => change([...entries, { name: "", amount: 0 }])}
      >
        + Добавить строку
      </button>
    </section>
  );
}

export function TreasuryPanel({
  input,
  result,
  change,
  view = "all",
}: {
  input: TreasuryInput;
  result: StateResult;
  change: (patch: Partial<TreasuryInput>) => void;
  view?: "all" | "orders" | "finance";
}) {
  return (
    <div className="economy-stack">
      {view !== "finance" && (
        <>
          <section className="economy-card">
            <div className="economy-card-head">
              <h2>Финансирование приказов</h2>
              <strong>
                Расходы{" "}
                {number(result.issues.length ? null : result.ordersTotal)}
              </strong>
            </div>
            <div className="economy-fields">
              {view === "all" && (
                <NumericField
                  label="Казна до хода"
                  value={input.opening}
                  change={(n) => change({ opening: n ?? NaN })}
                />
              )}
              <NumericField
                label="Базовое население"
                value={input.basePopulation}
                change={(n) => change({ basePopulation: n ?? NaN })}
              />
              <NumericField
                label="Цена агентуры"
                value={input.agentPrice}
                change={(agentPrice) => change({ agentPrice })}
              />
            </div>
            <Issues issues={result.issues} />
          </section>
          <div className="economy-order-grid">
            {result.orders.map((order) => {
              const setCount = (n: number) =>
                change({ counts: { ...input.counts, [order.id]: n } });
              return (
                <section
                  className="economy-card economy-order"
                  aria-label={order.title}
                  key={order.id}
                >
                  <h3>{order.title}</h3>
                  <dl className="economy-metrics">
                    <Metric label="Базовая цена" value={order.basePrice} />
                    <Metric label="Фактическая цена" value={order.price} />
                    <Metric label="Итоговые расходы" value={order.total} />
                  </dl>
                  <div className="economy-stepper">
                    <button
                      type="button"
                      aria-label={`Уменьшить количество · ${order.title}`}
                      disabled={
                        !Number.isInteger(order.count) || order.count <= 0
                      }
                      onClick={() => setCount(order.count - 1)}
                    >
                      −
                    </button>
                    <NumericField
                      label="Количество"
                      value={order.count}
                      change={(n) => setCount(n ?? NaN)}
                    />
                    <button
                      type="button"
                      aria-label={`Увеличить количество · ${order.title}`}
                      onClick={() =>
                        setCount(
                          Number.isInteger(order.count) && order.count >= 0
                            ? order.count + 1
                            : 1,
                        )
                      }
                    >
                      +
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
          <details className="economy-card economy-details">
            <summary>Как рассчитана стоимость приказов</summary>
            <p>
              Эффективное население = домен + вассалы × доля сюзерена ={" "}
              {number(result.effective)}.
            </p>
            <p>
              Цена реформы = базовая цена × {number(result.effective)} /{" "}
              {number(input.basePopulation)}. Цена агентуры берётся из поля
              ввода. Расходы = фактическая цена × количество.
            </p>
            <p>
              Итог по приказам:{" "}
              {number(result.issues.length ? null : result.ordersTotal)}.
            </p>
          </details>
        </>
      )}
      {view !== "orders" && (
        <div className="economy-columns">
          <Ledger
            title="Прочие поступления"
            nameLabel="Источник"
            entries={input.receipts}
            change={(receipts) => change({ receipts })}
            total={result.receipts}
          />
          <Ledger
            title="Прочие расходы"
            nameLabel="Назначение"
            entries={input.expenses}
            change={(expenses) => change({ expenses })}
            total={result.miscellaneous}
          />
        </div>
      )}
    </div>
  );
}
