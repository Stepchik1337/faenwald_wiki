"use client";
import { useEffect } from "react";
export function FocusRow({ id }: { id: string | null }) {
  useEffect(() => {
    if (!id) return;
    const frame = requestAnimationFrame(() =>
      document
        .getElementById("state-" + id)
        ?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [id]);
  return null;
}
