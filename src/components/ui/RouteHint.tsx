"use client";
import { useLinkStatus } from "next/link";

export function RouteHint() {
  const { pending } = useLinkStatus();
  return pending ? (
    <i className="route-hint" role="status" aria-label="Загрузка" />
  ) : null;
}
