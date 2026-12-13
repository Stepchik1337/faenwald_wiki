"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { gameRequest } from "@/components/GameForms";
import {
  categories,
  effectText,
  effectUnits,
  reformCategories,
  systemBindings,
  type Criterion,
  type Metric,
} from "@/domain/reforms";

export function MetricMatrix({
  metrics,
  editable = false,
}: {
  metrics: Metric[];
  editable?: boolean;
}) {
  const [items, setItems] = useState(metrics);
  const [selected, select] = useState<Metric | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving.current) return;
    const data = new FormData(event.currentTarget);
    const metric = {
      ...selected,
      name: String(data.get("name")),
      description: String(data.get("description")),
      group: String(data.get("group")),
      units: data.get("units") as Metric["units"],
      dimension: String(data.get("dimension")),
      direction: data.get("direction") as Metric["direction"],
      position: Number(data.get("position")),
      binding: String(data.get("binding") ?? selected.binding ?? "") || null,
      active: data.has("active"),
      ranges: Object.fromEntries(
        categories.map((category) => {
          const min = data.get(category + "min"),
            max = data.get(category + "max");
          return [
            category,
            min === "" && max === ""
              ? null
              : {
                  min: min === "" ? null : Number(min),
                  max: max === "" ? null : Number(max),
                  enabled: data.has(category + "enabled"),
                },
          ];
        }),
      ) as Metric["ranges"],
    };
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const updated = await gameRequest("/api/manage/reforms", "POST", {
        action: "metric",
        ...metric,
      });
      setItems((existing) =>
        [
          ...existing.filter((item) => item.id !== metric.id),
          { ...metric, version: updated.version },
        ].sort(
          (a, b) =>
            a.position - b.position || a.name.localeCompare(b.name, "ru"),
        ),
      );
      select(null);
      setMessage("Показатель и диапазоны сохранены.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Не удалось сохранить показатель.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {editable && (
        <button
          className="button"
          type="button"
          disabled={busy}
          onClick={() => {
            const id = crypto.randomUUID();
            select({
              id,
              version: 0,
              name: "",
              description: "",
              group: "",
              units: "ABSOLUTE",
              dimension: "",
              direction: "INCREASE",
              binding: null,
              position: 0,
              active: true,
              ranges: { small: null, medium: null, large: null },
            });
            setError("");
            setMessage("");
          }}
        >
          Добавить показатель
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {selected && (
        <form
          className="reform-settings"
          key={selected.id}
          onSubmit={(event) => void save(event)}
        >
          <h2>
            {selected.version
              ? "Редактирование показателя"
              : "Новый игровой показатель"}
          </h2>
          <fieldset disabled={busy}>
            <div className="reform-fields">
              <label>
                Название
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={selected.name}
                />
              </label>
              <label>
                Группа
                <input
                  name="group"
                  required
                  maxLength={100}
                  defaultValue={selected.group}
                />
              </label>
              <label>
                Описание
                <textarea
                  name="description"
                  rows={2}
                  maxLength={2000}
                  defaultValue={selected.description}
                />
              </label>
              <label>
                Системная привязка
                <select
                  name="binding"
                  defaultValue={selected.binding ?? ""}
                  disabled={selected.version > 0}
                >
                  <option value="">Пользовательский показатель</option>
                  {Object.entries(systemBindings).map(([key, binding]) => (
                    <option key={key} value={key}>
                      {binding.name} · {binding.unit} ·{" "}
                      {binding.kind === "INPUT" ? "параметр" : "результат"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Единица эффекта
                <select name="units" defaultValue={selected.units}>
                  {Object.entries(effectUnits).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Единица числа или коэффициента
                <input
                  name="dimension"
                  maxLength={40}
                  defaultValue={selected.dimension}
                />
              </label>
              <label>
                Направление
                <select name="direction" defaultValue={selected.direction}>
                  <option value="INCREASE">Увеличение</option>
                  <option value="DECREASE">Уменьшение</option>
                </select>
              </label>
              <label>
                Порядок
                <input
                  name="position"
                  type="number"
                  min={0}
                  max={9999}
                  defaultValue={selected.position}
                />
              </label>
              <label className="reform-check">
                <input
                  name="active"
                  type="checkbox"
                  defaultChecked={selected.active}
                />{" "}
                Активный показатель
              </label>
            </div>
            <p>
              Пустые границы означают, что диапазон не задан. Проценты вводятся
              числом, например 5 для 5%.
            </p>
            <div className="reform-fields">
              {categories.map((category) => (
                <fieldset className="reform-range" key={category}>
                  <legend>{reformCategories[category]}</legend>
                  <label>
                    Минимум
                    <input
                      name={category + "min"}
                      type="number"
                      min={0}
                      step="any"
                      defaultValue={selected.ranges[category]?.min}
                    />
                  </label>
                  <label>
                    Максимум
                    <input
                      name={category + "max"}
                      type="number"
                      min={0}
                      step="any"
                      defaultValue={selected.ranges[category]?.max}
                    />
                  </label>
                  <label className="reform-check">
                    <input
                      name={category + "enabled"}
                      type="checkbox"
                      defaultChecked={
                        selected.ranges[category]?.enabled ?? true
                      }
                    />{" "}
                    Доступен для оценки
                  </label>
                </fieldset>
              ))}
            </div>
            <div className="game-actions">
              <button className="button">
                {busy ? "Сохраняем…" : "Сохранить показатель"}
              </button>
              <button type="button" onClick={() => select(null)}>
                Отмена
              </button>
            </div>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </fieldset>
        </form>
      )}
      {!items.length ? (
        <p>Игровые показатели и диапазоны пока не настроены.</p>
      ) : (
        <div
          className="reform-table"
          role="region"
          aria-label="Диапазоны эффектов"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Игровой показатель</th>
                <th>Единица</th>
                {categories.map((key) => (
                  <th key={key}>{reformCategories[key]}</th>
                ))}
                {editable && (
                  <>
                    <th>Активность</th>
                    <th>Действия</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>
                      {item.group} ·{" "}
                      {item.direction === "INCREASE"
                        ? "увеличение"
                        : "уменьшение"}
                    </small>
                    {item.description && <small>{item.description}</small>}
                  </td>
                  <td>
                    {effectUnits[item.units]}
                    {item.dimension &&
                    (item.units === "ABSOLUTE" || item.units === "COEFFICIENT")
                      ? ` · ${item.dimension}`
                      : ""}
                  </td>
                  {categories.map((key) => {
                    const range = item.ranges[key];
                    return (
                      <td key={key}>
                        {range ? (
                          <>
                            {effectText(
                              range.min,
                              item.units,
                              item.dimension,
                              false,
                            )}{" "}
                            —{" "}
                            {effectText(
                              range.max,
                              item.units,
                              item.dimension,
                              false,
                            )}
                            {!range.enabled && <small>Отключён</small>}
                          </>
                        ) : (
                          "Не задан"
                        )}
                      </td>
                    );
                  })}
                  {editable && (
                    <>
                      <td>{item.active ? "Активен" : "Отключён"}</td>
                      <td>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            select(item);
                            setError("");
                            setMessage("");
                          }}
                        >
                          <ActionIcon name="edit" />
                          Редактировать
                        </button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function CriteriaEditor({
  initial,
  initialVersion,
}: {
  initial: Criterion[];
  initialVersion: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const saving = useRef(false);
  const total = items.reduce(
    (sum, item) => sum + (item.active ? item.points : 0),
    0,
  );
  function patch(id: string, changes: Partial<Criterion>) {
    setItems((existing) =>
      existing.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    );
  }
  async function send(action: "saveCriteria" | "publishCriteria") {
    if (
      saving.current ||
      (action === "publishCriteria" &&
        !window.confirm("Опубликовать новую версию критериев?"))
    )
      return;
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await gameRequest("/api/manage/reforms", "POST", {
        action,
        version,
        criteria: items,
      });
      setVersion(result.version);
      if (action === "publishCriteria") router.refresh();
      setNotice(
        action === "publishCriteria"
          ? `Опубликована версия ${result.version}.`
          : "Черновик сохранён.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Не удалось сохранить критерии.",
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      className="reform-settings"
      onSubmit={(event) => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent)
          .submitter as HTMLButtonElement | null;
        void send(
          button?.value === "publish" ? "publishCriteria" : "saveCriteria",
        );
      }}
    >
      <fieldset disabled={busy}>
        {items.map((item, index) => (
          <fieldset
            className="reform-range"
            key={item.id}
            aria-label={`Критерий ${index + 1}`}
          >
            <div className="reform-fields">
              <label>
                Название
                <input
                  required
                  maxLength={100}
                  value={item.name}
                  onChange={(e) => patch(item.id, { name: e.target.value })}
                />
              </label>
              <label>
                Описание
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={item.description}
                  onChange={(e) =>
                    patch(item.id, { description: e.target.value })
                  }
                />
              </label>
              <label>
                Максимум баллов
                <input
                  required
                  type="number"
                  min={1}
                  max={100}
                  value={item.points || ""}
                  onChange={(e) =>
                    patch(item.id, { points: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Порядок
                <input
                  required
                  type="number"
                  min={0}
                  max={9999}
                  value={item.position}
                  onChange={(e) =>
                    patch(item.id, { position: Number(e.target.value) })
                  }
                />
              </label>
              <label className="reform-check">
                <input
                  type="checkbox"
                  checked={item.active}
                  onChange={(e) => patch(item.id, { active: e.target.checked })}
                />{" "}
                Активен
              </label>
              <button
                type="button"
                onClick={() =>
                  setItems((existing) =>
                    existing.filter((entry) => entry.id !== item.id),
                  )
                }
              >
                Удалить из черновика
              </button>
            </div>
          </fieldset>
        ))}
        <p role="status">
          Максимум по активным критериям · {total} / 100 баллов
        </p>
        <div className="game-actions">
          <button
            type="button"
            disabled={items.length >= 50}
            onClick={() =>
              setItems((existing) => [
                ...existing,
                {
                  id: crypto.randomUUID(),
                  name: "",
                  description: "",
                  points: 1,
                  position: Math.min(9999, existing.length * 10),
                  active: true,
                },
              ])
            }
          >
            Добавить критерий
          </button>
          <button type="submit" value="save">
            <ActionIcon name="save" />
            Сохранить черновик
          </button>
          <button
            type="submit"
            className="button"
            value="publish"
            disabled={total !== 100}
          >
            Опубликовать критерии
          </button>
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
