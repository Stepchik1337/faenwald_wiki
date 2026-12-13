"use client";

import { useId } from "react";
import { stateDetails, type StateDetails } from "@/domain/game-states";
import { FormField, FormSection } from "./ui/Workspace";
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
  const prefix = useId();
  return (
    <GameForm
      url={id ? "/api/states/" + id : "/api/states"}
      method={id ? "PATCH" : "POST"}
      data={(fields) => (id ? { action: "edit", state: fields } : fields)}
      icon={id ? "save" : "plus"}
      label={id ? "Сохранить сведения" : "Создать черновик"}
      warnDirty
      validate={
        !id
          ? (input) => {
              const parsed = stateDetails.safeParse(input);
              return parsed.success
                ? {}
                : Object.fromEntries(
                    parsed.error.issues.map(({ path, message }) => [
                      String(path[0]),
                      message,
                    ]),
                  );
            }
          : undefined
      }
      redirect={
        id ? undefined : (result) => "/states/" + result.id + "?created=1"
      }
    >
      {(errors) => {
        const fields = names.map(([key, label, max]) => {
          const field = prefix + key;
          return (
            <FormField key={key} label={label} id={field} error={errors[key]}>
              <input
                id={field}
                name={key}
                maxLength={max}
                defaultValue={initial?.[key]}
                required
                aria-invalid={Boolean(errors[key]) || undefined}
                aria-describedby={errors[key] ? field + "-error" : undefined}
              />
            </FormField>
          );
        });
        const description = prefix + "description";
        return (
          <>
            <FormSection title="Государство">{fields.slice(0, 2)}</FormSection>
            <FormSection title="Устройство и правление">
              {fields.slice(2)}
            </FormSection>
            <FormField
              label="Краткое описание (необязательно)"
              id={description}
              error={errors.description}
            >
              <textarea
                id={description}
                name="description"
                rows={4}
                maxLength={1500}
                defaultValue={initial?.description}
                aria-invalid={Boolean(errors.description) || undefined}
                aria-describedby={
                  errors.description ? description + "-error" : undefined
                }
              />
            </FormField>
          </>
        );
      }}
    </GameForm>
  );
}
