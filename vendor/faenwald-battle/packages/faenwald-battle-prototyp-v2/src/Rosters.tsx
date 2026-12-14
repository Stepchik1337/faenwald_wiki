import { useState } from "react";
type Roster = { name: string; troops: string[]; format: "fw-roster-1" };
const key = "faenwald.rosters.v1";
function load(): Roster[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(list))
      return list.filter(
        (r) =>
          r?.format === "fw-roster-1" &&
          typeof r.name === "string" &&
          Array.isArray(r.troops) &&
          r.troops.length <= 39 &&
          r.troops.every((id: unknown) => typeof id === "string"),
      );
  } catch {}
  return [];
}
export function Rosters({
  army,
  apply,
}: {
  army?: string[];
  apply?: (r: Roster) => void;
}) {
  const [list, set] = useState(load),
    [note, tell] = useState("");
  function save(next: Roster[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
      tell("Сохранено в этом браузере");
    } catch {
      tell("Нет доступа к хранилищу браузера");
    }
  }
  return (
    <details>
      <summary>Шаблоны в браузере · {list.length}</summary>
      {army && (
        <button
          disabled={!army.length}
          onClick={() => {
            const name = prompt("Название шаблона в этом браузере")
              ?.trim()
              .slice(0, 60);
            if (
              name &&
              (!list.some((r) => r.name === name) ||
                confirm("Заменить шаблон?"))
            )
              save([
                { name, troops: army, format: "fw-roster-1" },
                ...list.filter((r) => r.name !== name),
              ]);
          }}
        >
          Запомнить состав
        </button>
      )}
      {!army && <p>Сохранение и применение доступны при сборе войска.</p>}
      {list.map((r, i) => (
        <div key={i}>
          <strong>
            {r.name} · {r.troops.length}
          </strong>
          <small>{r.troops.join(" · ")}</small>
          {army && (
            <button
              disabled={!apply || !!army.length}
              onClick={() => apply?.(r)}
            >
              В пустую зону
            </button>
          )}
          <button
            onClick={() => {
              if (confirm("Удалить шаблон «" + r.name + "»?"))
                save(list.filter((_, k) => i !== k));
            }}
          >
            Удалить
          </button>
        </div>
      ))}
      <small role="status">{note}</small>
    </details>
  );
}
