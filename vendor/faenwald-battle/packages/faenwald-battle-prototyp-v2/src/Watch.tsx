import css from "./pages/hex-grid/catalog.module.css";
import { useState, useEffect, useRef } from "react";
import { defaults } from "./state/constitution";
import { SCENARIOS } from "./state/scenario-state";
import { Preview } from "./pages/hex-grid/Catalog";
import { request } from "./state/network";
import { standard, type Field } from "./state/grid-state";

const known = new Map([
  ...defaults.troops.map((t) => [t.name, t.base || t.id] as const),
  ...SCENARIOS.flatMap((s) =>
    s.deployment.map(({ unit }) => [unit.title, unit.code] as const),
  ),
]);
type View = {
  field: Field | null;
  active: string | null;
  round: number;
  revision: number;
  log: string[];
  units: {
    cell: string;
    title: string;
    code?: string;
    rank?: number;
    leader?: boolean;
    flee?: boolean;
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
  const [connection, status] = useState(""),
    seq = useRef(0);
  function stop() {
    seq.current++;
    set(undefined);
    lock(false);
  }
  const visible = !!data;
  useEffect(() => {
    if (!visible) return;
    let done = false,
      ws: WebSocket,
      timer: number,
      attempt = 0;
    function connect() {
      const url = new URL("/api/battle-room", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      url.search = new URLSearchParams({ room, watch: "1" }).toString();
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (!done) {
          attempt = 0;
          status("В эфире");
          void read();
        }
      };
      ws.onmessage = () => {
        if (!done) void read();
      };
      ws.onclose = (e) => {
        if (done) return;
        if (e.code === 4003) {
          stop();
          tell("Наблюдение недоступно");
          return;
        }
        status("Восстановление соединения…");
        timer = window.setTimeout(
          connect,
          Math.min(15000, 600 * 2 ** attempt++),
        );
      };
    }
    connect();
    return () => {
      done = true;
      clearTimeout(timer);
      ws.close();
    };
  }, [visible, room]);
  async function read() {
    const token = ++seq.current;
    lock(true);
    try {
      const result = await request({ type: "watch", room });
      if (token !== seq.current) return;
      set(result);
      tell("");
    } catch (e) {
      if (token !== seq.current) return;
      set(undefined);
      tell((e as Error).message);
    } finally {
      if (token === seq.current) lock(false);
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
          onClose={stop}
        >
          <header>
            <button disabled={busy} onClick={read}>
              Обновить наблюдение
            </button>
            <button onClick={stop}>Закончить наблюдение</button>
          </header>
          <h3>
            Наблюдение · Раунд {data.round} · № {data.revision} · {connection} ·
            Активен {data.active ?? "—"}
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
                units={data.units.map((u) => ({
                  ...u,
                  troop: u.title,
                  code: u.code ?? known.get(u.title) ?? "",
                  info: {
                    active: data.active === u.cell,
                    leader: u.leader,
                    rank: u.rank,
                    flee: u.flee,
                  },
                }))}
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
