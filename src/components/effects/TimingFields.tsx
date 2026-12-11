"use client";
import { useState } from "react";
import {
  lastEffectTurn,
  type EffectTiming,
  type ReformEffectOptions,
} from "@/domain/game-effects";

export function TimingFields({
  start,
  end,
  onChange,
  configured = start !== null,
}: {
  start: number | null;
  end: number | null;
  configured?: boolean;
  onChange: (value: EffectTiming | null) => void;
}) {
  const [kind, setKind] = useState(
    !configured ? "" : end === null ? "permanent" : "temporary",
  );
  const [first, setFirst] = useState(start?.toString() ?? "");
  const [length, setLength] = useState(
    start !== null && end !== null ? String(end - start + 1) : "",
  );
  function change(durationKind: string, firstTurn: string, duration: string) {
    const startValue = Number(firstTurn);
    if (!Number.isSafeInteger(startValue) || startValue < 1)
      return onChange(null);
    if (durationKind === "permanent")
      return onChange({ kind: "permanent", start: startValue });
    const count = Number(duration);
    if (
      durationKind === "temporary" &&
      Number.isSafeInteger(count) &&
      count > 0
    )
      return onChange({
        kind: "temporary",
        start: startValue,
        duration: count,
      });
    onChange(null);
  }
  const last =
    kind === "temporary" && Number(first) > 0 && Number(length) > 0
      ? lastEffectTurn({
          kind: "temporary",
          start: Number(first),
          duration: Number(length),
        })
      : null;
  return (
    <div className="effect-timing">
      <label>
        Продолжительность
        <select
          value={kind}
          onChange={(event) => {
            const next = event.target.value;
            setKind(next);
            change(next, first, length);
          }}
        >
          <option value="">Выберите срок</option>
          <option value="permanent">Постоянный</option>
          <option value="temporary">Временный</option>
        </select>
      </label>
      <label>
        Ход начала
        <input
          type="number"
          step={1}
          min={1}
          value={first}
          onChange={(event) => {
            setFirst(event.target.value);
            change(kind, event.target.value, length);
          }}
        />
      </label>
      {kind === "temporary" && (
        <label>
          Количество ходов
          <input
            type="number"
            min={1}
            step={1}
            value={length}
            onChange={(event) => {
              setLength(event.target.value);
              change(kind, first, event.target.value);
            }}
          />
        </label>
      )}
      {last !== null && <p role="status">Последний ход действия · {last}</p>}
    </div>
  );
}

export function ReformModifierFields({
  onChange,
}: {
  onChange: (value: ReformEffectOptions | null | undefined) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [timing, setTiming] = useState<EffectTiming | null>(null);
  function update(name: string, summary: string, range: EffectTiming | null) {
    onChange(
      name.trim() && range
        ? { name, description: summary, timing: range }
        : null,
    );
  }
  return (
    <section className="effect-modifier-options">
      <label className="effect-checkbox">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            setEnabled(event.target.checked);
            if (event.target.checked) {
              setTiming(null);
              onChange(null);
            } else onChange(undefined);
          }}
        />{" "}
        Настроить модификатор при публикации
      </label>
      {enabled && (
        <>
          <label>
            Название модификатора
            <input
              maxLength={160}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                update(e.target.value, description, timing);
              }}
            />
          </label>
          <label>
            Описание модификатора
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                update(title, e.target.value, timing);
              }}
            />
          </label>
          <TimingFields
            start={null}
            end={null}
            onChange={(next) => {
              setTiming(next);
              update(title, description, next);
            }}
          />
        </>
      )}
    </section>
  );
}
