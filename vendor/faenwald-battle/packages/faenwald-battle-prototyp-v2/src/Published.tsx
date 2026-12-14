import { useEffect, useState } from "react";
import { Preview, types, type Entry } from "./pages/hex-grid/Catalog";
import { budgets } from "./state/muster";

export type Choice = {
  kind: "scenario" | "field";
  item: string;
  version: number;
  gold: number;
};
export function Published({
  choose,
}: {
  choose: (value: Choice | null) => void;
}) {
  const [kind, change] = useState<Choice["kind"]>("scenario"),
    [offset, page] = useState(0),
    [index, pick] = useState(0),
    [gold, budget] = useState(300000);
  const [data, set] = useState<{ items: Entry[]; more: boolean }>(),
    [error, tell] = useState("");
  useEffect(() => {
    const c = new AbortController();
    fetch(
      "/api/battle-catalog?scope=public&kind=" + kind + "&offset=" + offset,
      { signal: c.signal },
    )
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!c.signal.aborted) set(result);
      })
      .catch(() => {
        if (!c.signal.aborted) tell("Не удалось открыть каталог");
      });
    return () => c.abort();
  }, [kind, offset]);
  function reset(n: number) {
    set(undefined);
    page(n);
    pick(0);
    tell("");
    choose(null);
  }
  const entry = data?.items[index],
    p = entry?.payload,
    s = p && "field" in p ? p : null,
    f = p && ("field" in p ? p.field : p),
    muster = !s || s.type === "muster";
  useEffect(() => {
    choose(
      entry
        ? {
            kind,
            item: entry.id,
            version: entry.version,
            gold: muster ? gold : 0,
          }
        : null,
    );
  }, [entry, kind, gold, muster, choose]);
  return (
    <>
      <select
        aria-label="Источник"
        value={kind}
        onChange={(e) => {
          reset(0);
          change(e.target.value as Choice["kind"]);
        }}
      >
        <option value="scenario">Сценарии</option>
        <option value="field">Карты</option>
      </select>
      {!entry || !f ? (
        <small>{error || (data ? "Нет публикаций" : "Загрузка…")}</small>
      ) : (
        <>
          <select
            aria-label="Публикация"
            value={index}
            onChange={(e) => pick(+e.target.value)}
          >
            {data!.items.map((v, i) => (
              <option key={v.id} value={i}>
                {v.title} · v{v.version}
              </option>
            ))}
          </select>
          <div style={{ maxWidth: 245, margin: "auto" }}>
            <Preview field={f} units={s?.units ?? []} />
          </div>
          <small>
            {s ? types[s.type] : "Карта"} · {f.cells.length} гексов ·{" "}
            {entry.author || "Редакция"} ·{" "}
            {s
              ? s.edition
                ? "Устав №" + s.edition.id
                : "Прототип"
              : "Правила на момент создания"}
          </small>
          {s && <small>{s.description}</small>}
          {muster ? (
            <select
              aria-label="Бюджет"
              value={gold}
              onChange={(e) => budget(+e.target.value)}
            >
              {budgets.map((b) => (
                <option key={b.gold} value={b.gold}>
                  {b.name} · {b.gold.toLocaleString("ru-RU")}
                </option>
              ))}
            </select>
          ) : (
            <small>Готовые армии · {s?.units.length} формирований</small>
          )}
        </>
      )}
      {!!offset && <button onClick={() => reset(offset - 12)}>Назад</button>}
      {data?.more && <button onClick={() => reset(offset + 12)}>Далее</button>}
    </>
  );
}
