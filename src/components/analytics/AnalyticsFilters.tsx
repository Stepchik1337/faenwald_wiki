"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Form from "next/form";
import {
  metrics,
  metricCategories,
  type MetricId,
} from "@/domain/world-analytics";
type StateOption = { id: string; name: string; mine: number };

export function AnalyticsFilters({
  available,
  turns,
  selected,
  metric,
  search,
  order,
  compare,
  history,
  states,
  mine,
}: {
  available: MetricId[];
  turns: { id: string; number: number }[];
  selected: string;
  metric: MetricId | null;
  search: string;
  order: string;
  compare: string[];
  history: string;
  states: StateOption[];
  mine: StateOption[];
}) {
  return (
    <Form action="/states/analytics" className="atlas-filters">
      <label>
        Игровой ход
        <select
          name="turn"
          defaultValue={selected}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          {turns.map((turn) => (
            <option value={turn.id} key={turn.id}>
              Ход {turn.number}
            </option>
          ))}
        </select>
      </label>
      <label>
        Рейтинг
        <select
          name="metric"
          defaultValue={metric ?? ""}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          {!metric && <option value="">Выберите показатель</option>}
          {Object.entries(metricCategories).map(([id, title]) => {
            const values = available.filter(
              (key) => metrics[key].category === id,
            );
            return (
              values.length > 0 && (
                <optgroup key={id} label={title}>
                  {values.map((key) => (
                    <option key={key} value={key}>
                      {metrics[key].title}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      </label>
      <label>
        Поиск
        <input
          name="q"
          maxLength={120}
          defaultValue={search}
          placeholder="Название государства"
        />
      </label>
      <label>
        Сортировка
        <select name="order" defaultValue={order}>
          <option value="high">Большие значения сверху</option>
          <option value="low">Малые значения сверху</option>
        </select>
      </label>
      {mine.length > 0 && (
        <label>
          Моё государство
          <select
            name="focus"
            defaultValue=""
            onChange={(e) => {
              const form = e.currentTarget.form;
              const search = form?.elements.namedItem("q");
              if (search instanceof HTMLInputElement) search.value = "";
              form?.requestSubmit();
            }}
          >
            <option value="">Перейти к строке…</option>
            {mine.map((state) => (
              <option key={state.id} value={state.id}>
                {state.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {compare.map((id) => (
        <input type="hidden" name="compare" value={id} key={id} />
      ))}
      {history && states.some((s) => s.id === history) && (
        <input type="hidden" name="history" value={history} />
      )}
      <button>
        <ActionIcon name="check" />
        Применить
      </button>
    </Form>
  );
}

export function CompareForm({
  states,
  chosen,
  hidden,
  keyId,
}: {
  states: StateOption[];
  chosen: string[];
  hidden: Record<string, string>;
  keyId?: string;
}) {
  return (
    <Form action="/states/analytics" className="atlas-filters" key={keyId}>
      {Object.entries(hidden)
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <input type="hidden" name={name} value={value} key={name} />
        ))}
      {Array.from({ length: 4 }, (_, index) => (
        <label key={index}>
          Государство {index + 1}
          <select
            name="compare"
            defaultValue={chosen[index] ?? ""}
            required={index < 2}
          >
            <option value="">Выбрать…</option>
            {states.map((state) => (
              <option value={state.id} key={state.id}>
                {state.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button>
        <ActionIcon name="compare" />
        Сравнить
      </button>
    </Form>
  );
}
