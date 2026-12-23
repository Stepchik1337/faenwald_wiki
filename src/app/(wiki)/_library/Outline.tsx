"use client";
import { useEffect, useState } from "react";
import s from "./library.module.css";
export function Outline({
  headings,
}: {
  headings: { level: number; label: string; id: string }[];
}) {
  const [current, set] = useState("");
  useEffect(() => {
    const nodes = headings.map((h) => document.getElementById(h.id));
    function update() {
      const active = nodes.findLast(
        (el) => el && el.getBoundingClientRect().top <= 155,
      );
      set(active?.id || "");
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [headings]);
  const base = Math.min(...headings.map((h) => h.level));
  return (
    <details open className={s.outline}>
      <summary>Содержание</summary>
      <nav aria-label="Разделы статьи">
        {headings.map((h) => (
          <a
            href={"#" + h.id}
            key={h.id}
            style={{ paddingLeft: (h.level - base) * 13 }}
            aria-current={current === h.id ? "location" : undefined}
          >
            {h.label}
          </a>
        ))}
      </nav>
    </details>
  );
}
