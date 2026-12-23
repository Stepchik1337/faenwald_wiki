import Link from "next/link";
import { label } from "@/domain/i18n";
import type { Content } from "@/domain/content";
import s from "./library.module.css";

const tabs = [
  ["/catalog", "Главная"],
  ["/catalog/sections", "Разделы"],
  ["/catalog/timeline", "Хронология"],
  ["/catalog/changes", "Правки"],
  ["/catalog?search=1", "Поиск по вики"],
] as const;
export function Library({
  active,
  children,
}: {
  active: (typeof tabs)[number][1];
  children: React.ReactNode;
}) {
  return (
    <div className={s.library}>
      <nav className={s.bar} aria-label="Энциклопедия">
        <Link href="/catalog">
          <b>FAENWALD</b> вики
        </Link>
        {tabs.map(([url, name]) => (
          <Link
            key={url}
            href={url}
            aria-current={active === name ? "page" : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}

const tones: Record<Content["type"], string> = {
  "General article": "var(--bronze)",
  State: "#d78488",
  Region: "#7f9c3f",
  Province: "#dae2ac",
  Settlement: "#a8a59f",
  Character: "#d78488",
  Dynasty: "#f18a8a",
  "Historical event": "#edd3a3",
  War: "var(--accent)",
  Religion: "#a8a59f",
  Organization: "#d5af70",
  Culture: "#ac966d",
  Item: "#a8a59f",
  "Game mechanic": "#7f9c3f",
  Document: "var(--muted)",
};
export function tone(type: Content["type"]) {
  return { "--tone": tones[type] } as React.CSSProperties;
}
export function Badge({ type }: { type: Content["type"] }) {
  return (
    <span style={tone(type)} className={s.badge}>
      {label(type)}
    </span>
  );
}
