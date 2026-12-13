"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  metrics,
  metricVisibility,
  type MetricId,
  type Visibility,
} from "@/domain/world-analytics";
import { gameRequest } from "@/components/GameForms";

export function VisibilityForm({
  metric,
  visibility,
  revision,
}: {
  metric: MetricId;
  visibility: Visibility;
  revision: number;
}) {
  const [next, setNext] = useState(visibility);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <form
      className="atlas-policy-form"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || next === visibility) return;
        const wider = next === "PUBLIC" || next === "PLAYER";
        if (
          wider &&
          !window.confirm(
            `Открыть показатель «${metrics[metric].title}» (${metricVisibility[next]})? Значения, позиции и историческая динамика действующих государств станут доступны этой аудитории.`,
          )
        )
          return;
        setBusy(true);
        setMessage("");
        try {
          await gameRequest("/api/manage/analytics", "POST", {
            metric,
            visibility: next,
            revision,
            confirmed: wider,
          });
          setMessage("Сохранено.");
          router.refresh();
        } catch (error) {
          setMessage(
            error instanceof Error ? error.message : "Изменение не сохранено.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <select
        aria-label={`Публичность: ${metrics[metric].title}`}
        value={next}
        onChange={(event) => setNext(event.target.value as Visibility)}
      >
        {Object.entries(metricVisibility).map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
      <button disabled={busy || next === visibility}>
        <ActionIcon name="save" />
        Сохранить
      </button>
      {message && <span role="status">{message}</span>}
    </form>
  );
}
