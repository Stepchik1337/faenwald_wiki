"use client";
import { useEffect, useState } from "react";
import { headingId } from "@/domain/content";
export function TableOfContents({ headings }: { headings: string[] }) {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setCurrent(entry.target.id);
      },
      { rootMargin: "0px 0px -65% 0px" },
    );
    const elements = document.querySelectorAll(".prose h2,.prose h3");
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return (
    <nav aria-label="Оглавление">
      {headings.map((h, i) => (
        <a
          aria-current={current === headingId(h) ? "location" : undefined}
          key={i}
          href={"#" + headingId(h)}
        >
          {h}
        </a>
      ))}
    </nav>
  );
}
