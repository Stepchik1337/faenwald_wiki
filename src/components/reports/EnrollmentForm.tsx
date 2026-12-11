"use client";
import { useState } from "react";
import { ReportAction } from "./ReportEditor";

export function EnrollmentForm({
  stateId,
  turns,
  first,
}: {
  stateId: string;
  turns: { id: string; number: number }[];
  first: number | null;
}) {
  const [turn, setTurn] = useState(
    turns.find((t) => t.number === first)?.id ?? turns[0]?.id ?? "",
  );
  if (!turn) return null;
  return (
    <details>
      <summary>Отправная точка отчётности</summary>
      <label>
        Первый ход{" "}
        <select value={turn} onChange={(e) => setTurn(e.target.value)}>
          {turns.map((t) => (
            <option key={t.id} value={t.id}>
              {t.number}
            </option>
          ))}
        </select>
      </label>
      <ReportAction stateId={stateId} turnId={turn} action="enroll" />
    </details>
  );
}
