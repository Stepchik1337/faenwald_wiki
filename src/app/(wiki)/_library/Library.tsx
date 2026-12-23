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
  State: "#a72b35",
  Region: "#7f9c3f",
  Province: "#ac966d",
  Settlement: "#a8a59f",
  Character: "#ac966d",
  Dynasty: "#a72b35",
  "Historical event": "#ac966d",
  War: "var(--accent)",
  Religion: "#a8a59f",
  Organization: "#7f9c3f",
  Culture: "#ac966d",
  Item: "#a8a59f",
  "Game mechanic": "#7f9c3f",
  Document: "var(--bronze)",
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
