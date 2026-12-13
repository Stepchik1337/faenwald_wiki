import { useEffect, useState } from "react";
import { request, type Snapshot } from "./state/network";
import { SCENARIOS } from "./state/scenario-state";
import styles from "./app.module.css";

type Summary = Pick<Snapshot, "room" | "side" | "status" | "updated"> & {
  scenario: string;
  gold?: number;
  mapName?: string;
  opponent: string | null;
  round: number;
  turn: boolean;
  interrupt: boolean;
};
const titles = {
  waiting: "Ожидание соперника",
  active: "В бою",
  deploying: "Расстановка",
  closed: "Закрыта",
};
function scenario(r: Summary) {
  if (r.gold)
    return (
      "Сбор войска · " + r.gold.toLocaleString("ru-RU") + " · " + r.mapName
    );
  return SCENARIOS.find((s) => s.id === r.scenario)?.name ?? r.scenario;
}
export function RecentRooms() {
  const [rooms, setRooms] = useState<Summary[]>([]);
  const [info, notify] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, reload] = useState(0);
  const [query, search] = useState("");
  const [filter, select] = useState("");
  useEffect(() => {
    let current = true;
    setLoading(true);
    notify("");
    request({ type: "lobby" })
      .then((data) => {
        if (!current) return;
        setRooms(data.rooms);
        if (data.missing)
          notify("Часть комнат недоступна. Обновите список позже.");
      })
      .catch((e) => {
        if (current) {
          setRooms([]);
          notify(e.message);
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [refresh]);
  const found = rooms.filter(
    (r) =>
      (!filter || r.status === filter || (filter === "mine" && r.turn)) &&
      [scenario(r), r.opponent, r.room]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className={styles.recent}>
      <header>
        <h2>Мои сражения</h2>
        <button disabled={loading} onClick={() => reload(refresh + 1)}>
          Обновить
        </button>
      </header>
      <p>Последние 12 комнат · Для более ранних партий используйте ссылку.</p>
      <div className={styles.filters}>
        <input
          type="search"
          aria-label="Поиск сражений"
          value={query}
          placeholder="Соперник, сценарий или код"
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Статус сражения"
          value={filter}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Все партии</option>
          <option value="mine">Мой ход</option>
          {Object.entries(titles).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <p role="status">
        {loading
          ? "Загрузка…"
          : info ||
            (!rooms.length
              ? "Здесь появятся созданные и принятые комнаты."
              : !found.length
                ? "Совпадений нет. Измените запрос или статус."
                : "")}
      </p>
      {found.map((r) => (
        <a
          target="_parent"
          href={"/battle?room=" + r.room}
          key={r.room}
          className={styles.match}
        >
          <div>
            <strong>{scenario(r)}</strong>
            <span>
              {r.side === "blue" ? "Синие" : "Красные"}
              {r.opponent ? " · " + r.opponent : ""}
            </span>
            <small>
              № {r.room.slice(0, 8)} ·{" "}
              {new Date(r.updated).toLocaleString("ru-RU", {
                dateStyle: "short",
                timeStyle: "short",
              })}
            </small>
          </div>
          <div>
            <b data-turn={r.turn}>
              {r.turn
                ? r.interrupt
                  ? "Ваш оппортун"
                  : "Ваш ход"
                : titles[r.status]}
            </b>
            {r.round > 0 && <span>Раунд {r.round}</span>}
            <small>{r.status === "closed" ? "Посмотреть" : "Открыть"} →</small>
          </div>
        </a>
      ))}
    </section>
  );
}
