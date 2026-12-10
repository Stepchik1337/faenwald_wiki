"use client";

import { useState } from "react";
import type { Issue } from "@/domain/economy/types";

const numberFormat = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
});
const rateFormat = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  maximumFractionDigits: 8,
});

export function number(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? "—"
    : numberFormat.format(value);
}
export function percent(value: number) {
  return Number.isFinite(value) ? rateFormat.format(value) : "—";
}
export function NumericField({
  label,
  value,
  change,
  fraction = false,
}: {
  label: string;
  value: number | null;
  change: (value: number | null) => void;
  fraction?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const display =
    value === null || !Number.isFinite(value)
      ? ""
      : fraction
        ? value === 2 / 3
          ? "2/3"
          : String(value * 100)
        : String(value);
  return (
    <label className="economy-field">
      {label}
      {fraction && " (%)"}
      <input
        type="text"
        inputMode="decimal"
        value={editing ?? display}
        onBlur={() => setEditing(null)}
        onChange={(event) => {
          const raw = event.currentTarget.value;
          const amount = raw.trim().replace(",", ".");
          setEditing(raw);
          if (fraction && amount === "2/3") change(2 / 3);
          else if (!amount) change(null);
          else if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(amount))
            change(Number(amount) / (fraction ? 100 : 1));
          else change(NaN);
        }}
      />
    </label>
  );
}

export function Issues({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  return (
    <ul className="economy-errors" role="status">
      {issues.map(({ field, message }, i) => (
        <li key={field + i}>{message}</li>
      ))}
    </ul>
  );
}

export function Metric({
  label,
  value,
  signed = false,
}: {
  label: string;
  value: number | null | undefined;
  signed?: boolean;
}) {
  const sign =
    !signed || value == null || value === 0
      ? ""
      : value > 0
        ? "economy-positive"
        : "economy-negative";
  return (
    <div className="economy-metric">
      <dt>{label}</dt>
      <dd className={sign}>{number(value)}</dd>
    </div>
  );
}
