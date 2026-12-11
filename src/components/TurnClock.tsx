"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function TurnClock({
  number,
  period,
  name,
  endsAt,
  displayDate,
  timeZone,
  pausedAt,
}: {
  number: number;
  period: string;
  name: string | null;
  endsAt: string;
  displayDate: string;
  timeZone: string;
  pausedAt: string | null;
}) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(refresh);
    };
  }, [router]);
  const minutes =
    now === null
      ? null
      : Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 60000));
  const parts = new Intl.NumberFormat("ru", {
    style: "unit",
    unit: "day",
    unitDisplay: "short",
  });
  return (
    <aside className="game-panel turn-clock" aria-label="Игровое время">
      <strong>
        ХОД {number} · {period} гг.{name && ` · ${name}`}
      </strong>
      {pausedAt ? (
        <span>Автоматическая смена приостановлена</span>
      ) : (
        <>
          <span>
            Следующая смена <time dateTime={endsAt}>{displayDate}</time> ·{" "}
            {timeZone}
          </span>
          {minutes !== null && (
            <span>
              {minutes === 0
                ? "Ожидается автоматическая смена"
                : `До смены ${parts.format(Math.floor(minutes / 1440))} ${Math.floor(minutes / 60) % 24} ч ${minutes % 60} мин`}
            </span>
          )}
        </>
      )}
    </aside>
  );
}
