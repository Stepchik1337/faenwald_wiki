"use client";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { gameRequest } from "@/components/GameForms";
import type { EffectTiming } from "@/domain/game-effects";
import { effectUnits, type Metric } from "@/domain/reforms";
import { TimingFields } from "./TimingFields";

type Current = {
  effect_id: string;
  state_id: string;
  metric_id: string;
  name: string;
  description: string;
  magnitude: number;
  direction: Metric["direction"];
  start_turn: number | null;
  end_turn: number | null;
  version: number;
};
export function EffectEditor({
  action,
  current,
  turn,
  metrics,
  states,
}: {
  action: "grant" | "configure" | "correct" | "revoke";
  current?: Current;
  turn: number | null;
  metrics: {
    id: string;
    name: string;
    active: number;
    units: Metric["units"];
    dimension: string;
  }[];
  states: { id: string; name: string; status: string }[];
}) {
  const router = useRouter();
  const [timing, setTiming] = useState<EffectTiming | null>(
    current?.start_turn
      ? current.end_turn === null
        ? { kind: "permanent", start: current.start_turn }
        : {
            kind: "temporary",
            start: current.start_turn,
            duration: current.end_turn - current.start_turn + 1,
          }
      : null,
  );
  const [metricId, setMetric] = useState(current?.metric_id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const id = useRef<string | null>(null);
  const saving = useRef(false);
  const expected = useRef(current?.version);
  const metric = metrics.find((item) => item.id === metricId);
  const title = {
    grant: "Назначить эффект",
    configure: "Настроить срок",
    correct: "Исправить параметры",
    revoke: "Прекратить действие",
  }[action];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      saving.current ||
      ((action === "revoke" || action === "correct") &&
        !window.confirm(title + "?"))
    )
      return;
    const fields = new FormData(event.currentTarget);
    const reason = String(fields.get("reason"));
    id.current ??= crypto.randomUUID();
    let command: object;
    if (action === "revoke")
      command = {
        action,
        id: current?.effect_id,
        version: expected.current,
        reason,
        confirmed: true,
      };
    else {
      const document = {
        name: String(fields.get("name")),
        description: String(fields.get("description")),
      };
      const value = {
        metricId,
        magnitude: Number(fields.get("magnitude")),
        direction: fields.get("direction"),
      };
      if (action === "grant")
        command = {
          action,
          id: id.current,
          stateId: fields.get("state"),
          ...document,
          ...value,
          timing,
          reason,
        };
      else if (action === "configure")
        command = {
          action,
          id: current?.effect_id,
          version: expected.current,
          ...document,
          timing,
          reason,
        };
      else
        command = {
          action,
          id: current?.effect_id,
          version: expected.current,
          ...document,
          ...value,
          reason,
          confirmed: true,
        };
    }
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await gameRequest("/api/manage/effects", "POST", command);
      expected.current = result.version;
      setMessage(
        action === "grant" ? "Модификатор назначен." : "Изменение сохранено.",
      );
      router.refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Не удалось сохранить модификатор.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <details className="effect-action">
      <summary>{title}</summary>
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={busy || (action === "grant" && Boolean(message))}>
          {action === "grant" && (
            <label>
              Государство
              <select name="state" required defaultValue="">
                <option value="">Выберите государство</option>
                {states
                  .filter((state) => state.status !== "ARCHIVED")
                  .map((state) => (
                    <option key={state.id} value={state.id}>
                      {state.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {action !== "revoke" && (
            <>
              <label>
                Название модификатора
                <input
                  name="name"
                  required
                  maxLength={160}
                  defaultValue={current?.name}
                />
              </label>
              <label>
                Описание модификатора
                <textarea
                  name="description"
                  rows={2}
                  maxLength={2000}
                  defaultValue={current?.description}
                />
              </label>
            </>
          )}
          {(action === "grant" || action === "correct") && (
            <>
              <label>
                Игровой показатель
                <select
                  required
                  value={metricId}
                  onChange={(event) => setMetric(event.target.value)}
                >
                  <option value="">Выберите показатель</option>
                  {metrics
                    .filter(
                      (item) => item.active || item.id === current?.metric_id,
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Величина{metric ? ` · ${effectUnits[metric.units]}` : ""}
                <input
                  name="magnitude"
                  required
                  min={0}
                  step="any"
                  type="number"
                  defaultValue={current?.magnitude}
                />
              </label>
              <label>
                Направление
                <select
                  name="direction"
                  defaultValue={current?.direction ?? "INCREASE"}
                >
                  <option value="INCREASE">Увеличение</option>
                  <option value="DECREASE">Уменьшение</option>
                </select>
              </label>
            </>
          )}
          {(action === "grant" || action === "configure") && (
            <TimingFields
              start={current?.start_turn ?? turn}
              end={current?.end_turn ?? null}
              configured={current?.start_turn != null}
              onChange={setTiming}
            />
          )}
          <label>
            Основание
            <textarea name="reason" required rows={2} maxLength={2000} />
          </label>
          <button
            type="submit"
            className="button"
            disabled={
              turn === null ||
              (!timing && (action === "grant" || action === "configure"))
            }
          >
            {busy
              ? "Сохраняем…"
              : action === "grant"
                ? "Подтвердить назначение"
                : title}
          </button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
      {action === "grant" && message && (
        <button
          type="button"
          onClick={() => {
            id.current = null;
            setMessage("");
          }}
        >
          Назначить ещё один эффект
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </details>
  );
}
