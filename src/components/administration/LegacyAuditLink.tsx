"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function LegacyAuditLink() {
  const router = useRouter();
  useEffect(() => {
    const follow = () => {
      if (location.hash === "#audit")
        router.replace("/manage/audit" + location.search + "#audit");
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [router]);
  return null;
}
