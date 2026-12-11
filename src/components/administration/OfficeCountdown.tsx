"use client";
import { useEffect, useState } from "react";
export function OfficeCountdown({
  end,
  paused,
}: {
  end: string;
  paused: boolean;
}) {
  const [time, setTime] = useState<number | null>(null);
  useEffect(() => {
    if (paused) return;
    const update = () => setTime(Date.now());
    update();
    const timer = window.setInterval(update, 30000);
    return () => clearInterval(timer);
  }, [paused]);
  const left =
    time === null
      ? null
      : Math.max(0, Math.ceil((Date.parse(end) - time) / 60000));
  return (
    <span>
      {paused
        ? "Календарь на паузе"
        : left === null
          ? "До смены хода"
          : left === 0
            ? "Ожидает смены"
            : `До смены · ${Math.floor(left / 60)} ч ${left % 60} мин`}
    </span>
  );
}
