import css from "./pages/hex-grid/catalog.module.css";
import { useState } from "react";
import { Preview } from "./pages/hex-grid/Catalog";
import { request } from "./state/network";
import { standard, type Field } from "./state/grid-state";

type View = {
  field: Field | null;
  round: number;
  revision: number;
  log: string[];
  units: {
    cell: string;
    title: string;
    side: "red" | "blue";
    facing: number;
    health: number;
    morale: number;
  }[];
};
export function Watch({ room }: { room: string }) {
  const [data, set] = useState<View>(),
    [error, tell] = useState(""),
    [busy, lock] = useState(false);
  async function read() {
    lock(true);
    try {
      const result = await request({ type: "watch", room });
      set(result);
      tell("");
    } catch (e) {
      set(undefined);
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button disabled={busy} onClick={read}>
        Наблюдать
      </button>
      {error && <p role="status">{error}</p>}
      {data && (
        <dialog
          className={css.book}
          aria-label="Наблюдение"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => set(undefined)}
        >
          <header>
            <button disabled={busy} onClick={read}>
              Обновить наблюдение
            </button>
            <button onClick={() => set(undefined)}>Закончить наблюдение</button>
          </header>
          <h3>
            Наблюдение · Раунд {data.round} · № {data.revision}
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,310px),1fr))",
              gap: 12,
            }}
          >
            <div>
              <Preview
                field={data.field ?? { name: "Исходное поле", cells: standard }}
                units={data.units.map((u) => ({ ...u, troop: u.title }))}
              />
            </div>
            <div>
              {data.units.map((u) => (
                <p key={u.cell}>
                  {u.side === "red" ? "Красные" : "Синие"} · {u.cell} ·{" "}
                  {u.title} · Здоровье {u.health} · Мораль {u.morale}
                </p>
              ))}
              <h3>Подтверждённые события</h3>
              {data.log.map((t, i) => (
                <p key={i}>{t}</p>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
export function Permission({
  room,
  enabled,
}: {
  room: string;
  enabled: boolean;
}) {
  const [info, tell] = useState(""),
    [busy, lock] = useState(false);
  return (
    <>
      <button
        disabled={busy}
        onClick={async () => {
          if (
            !enabled &&
            !confirm(
              "Разрешить всем вошедшим по ссылке видеть поле, отряды и журнал этого боя? Чат останется закрытым.",
            )
          )
            return;
          lock(true);
          try {
            await request({ type: "visibility", room, enabled: !enabled });
            tell(enabled ? "Доступ отозван" : "Наблюдение разрешено по ссылке");
          } catch (e) {
            tell((e as Error).message);
          } finally {
            lock(false);
          }
        }}
      >
        {enabled ? "Закрыть наблюдение" : "Разрешить наблюдение"}
      </button>
      {info && <p role="status">{info}</p>}
    </>
  );
}
