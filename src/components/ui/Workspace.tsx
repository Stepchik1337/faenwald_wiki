import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import Form from "next/form";
import type { ComponentProps, ReactNode } from "react";
import { TableViewport, SavedViews } from "./WorkspacePreferences";
import "./workspace.css";

export function DataTable({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <TableViewport label={label}>
      <table className={className}>{children}</table>
    </TableViewport>
  );
}

export function PageHeading({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="fw-heading">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      {actions}
    </header>
  );
}

export function SectionPanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="fw-panel">
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="fw-form-section">
      <legend>{title}</legend>
      <div className="game-fields">{children}</div>
    </fieldset>
  );
}

export function FormField({
  label,
  id,
  children,
  error,
}: {
  label: string;
  id: string;
  children: ReactNode;
  error?: string;
}) {
  return (
    <div className="fw-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && (
        <small id={id + "-error"} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

export function SearchField({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label>
      {label}
      <input type="search" {...props} />
    </label>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="fw-empty">{children}</p>;
}

export function StatusBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "positive" | "warning" | "critical" | "neutral";
}) {
  return (
    <span className="fw-status" data-tone={tone}>
      {children}
    </span>
  );
}

export function Tabs({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <nav className={"fw-tabs " + className} aria-label={label}>
      {children}
    </nav>
  );
}

export function ActionMenu({
  label = "Действия",
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return (
    <details className="fw-row-menu">
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  );
}

export function MetricStrip({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <dl className={"fw-metrics " + className} aria-label={label}>
      {children}
    </dl>
  );
}

export type FilterValue =
  string | number | boolean | string[] | undefined | null;
export function FilterBar({
  action,
  children,
  extra,
  filters,
  account,
  presets = [],
  reset,
  count,
}: {
  action: string;
  children: ReactNode;
  extra?: ReactNode;
  filters?: Record<string, FilterValue>;
  account?: string | null;
  presets?: { label: string; href: string }[];
  reset?: string;
  count?: { shown: number; more: boolean } | null;
}) {
  const params = new URLSearchParams();
  for (const [key, val] of Object.entries(filters ?? {})) {
    if (key === "page" || !val) continue;
    if (Array.isArray(val))
      for (const item of val) {
        if (item) params.append(key, item);
      }
    else params.set(key, String(val));
  }
  const [path, anchor] = action.split("#");
  const current =
    path + (params.size ? "?" + params : "") + (anchor ? "#" + anchor : "");
  return (
    <section className="fw-filters">
      <Form className="fw-filter-form" action={action} aria-label="Фильтры">
        <div className="fw-filter-fields">{children}</div>
        {extra && (
          <details>
            <summary>Дополнительные фильтры</summary>
            <div className="fw-filter-fields">{extra}</div>
          </details>
        )}
      </Form>
      <div className="fw-filter-meta">
        <small>
          Применено параметров: {new Set(params.keys()).size}
          {count &&
            ` · На странице: ${count.shown}${count.more ? " · Есть следующая страница" : ""}`}
        </small>
        {reset && (
          <Link href={reset}>
            <ActionIcon name="reset" />
            Сбросить фильтры
          </Link>
        )}
      </div>
      {presets.length > 0 && (
        <Tabs label="Готовые представления">
          {presets.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              aria-current={current === href ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </Tabs>
      )}
      {account && (
        <SavedViews
          key={account + path}
          account={account}
          path={path}
          current={current}
        />
      )}
    </section>
  );
}

export function Pagination({
  page,
  hasNext,
  href,
  label = "Страницы",
}: {
  page: number;
  hasNext: boolean;
  href: (page: number) => string;
  label?: string;
}) {
  if (page === 1 && !hasNext) return null;
  return (
    <nav className="fw-pagination" aria-label={label}>
      {page > 1 && <Link href={href(page - 1)}>← Назад</Link>}
      <span>Страница {page}</span>
      {hasNext && <Link href={href(page + 1)}>Далее →</Link>}
    </nav>
  );
}
