"use client";

import type { StateDetails } from "@/domain/game-states";
import { GameForm } from "./GameForms";

const names = [
  ["name", "Название государства", 120],
  ["shortName", "Краткое наименование", 48],
  ["government", "Форма правления", 100],
  ["ruler", "Имя правителя", 100],
  ["capital", "Столица", 100],
] as const;

export function StateDetailsForm({
  id,
  initial,
}: {
  id?: string;
  initial?: StateDetails;
}) {
  return (
    <GameForm
      url={id ? "/api/states/" + id : "/api/states"}
      method={id ? "PATCH" : "POST"}
      data={(fields) => (id ? { action: "edit", state: fields } : fields)}
      label={id ? "Сохранить сведения" : "Создать черновик"}
      redirect={id ? undefined : (result) => "/states/" + result.id}
    >
      <div className="game-fields">
        {names.map(([key, label, max]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              maxLength={max}
              defaultValue={initial?.[key]}
              required
            />
          </label>
        ))}
      </div>
      <label>
        Краткое описание
        <textarea
          name="description"
          rows={4}
          maxLength={1500}
          defaultValue={initial?.description}
        />
      </label>
    </GameForm>
  );
}
