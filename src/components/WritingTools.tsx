"use client";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { EditorView } from "prosemirror-view";

export function WritingTools({
  view,
  children,
}: {
  view: EditorView;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current!;
    const viewport = window.visualViewport;
    function place() {
      if (view.isDestroyed) return;
      const { head, from, to } = view.state.selection;
      const rect = view.coordsAtPos(
        from === 0 && to === view.state.doc.content.size ? 1 : head,
      );
      const top = viewport?.offsetTop ?? 0,
        bottom = top + (viewport?.height ?? innerHeight);
      bar.style.visibility =
        rect.top > bottom || rect.bottom < top + 50 ? "hidden" : "visible";
      bar.style.left =
        Math.max(
          6,
          Math.min(innerWidth - bar.offsetWidth - 6, rect.left - 20),
        ) + "px";
      const first = view.dom.getBoundingClientRect().top;
      bar.style.top =
        (rect.top - bar.offsetHeight > Math.max(top + 112, first) ||
        rect.bottom + bar.offsetHeight + 12 > bottom
          ? rect.top - bar.offsetHeight - 8
          : rect.bottom + 8) + "px";
    }
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  });
  return (
    <div
      ref={ref}
      className="writing-tools"
      role="group"
      aria-label="Контекстные инструменты"
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}
