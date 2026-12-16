import { Counter, Horses, type Insignia } from "../../units/Counter";
import { capacities } from "../../state/muster";
import { neighbours } from "../../state/grid-state";
import { launchCatalog } from "../../state/battle-state";
import { useEffect, useRef, useState, useMemo, useId } from "react";
import {
  type Field,
  geometry,
  standardBoard,
  boundsOf,
} from "../../state/grid-state";
import { defaults, type Edition } from "../../state/constitution";
import { texture, root } from "../../hex/topographic";
import { hexPoints } from "../../hex/hex-layout";
import css from "./catalog.module.css";

export const types = {
  lesson: "Учебный",
  fixed: "Готовый бой",
  muster: "Сбор войска",
  test: "Проверка механики",
  lab: "Лаборатория",
};
type Unit = {
  code?: string;
  info?: Insignia;
  side: "blue" | "red";
  troop: string;
  cell: string;
  facing: number;
};
type Scenario = {
  name: string;
  description: string;
  type: keyof typeof types;
  units: Unit[];
  fieldId: string;
  fieldVersion: number;
  field: Field;
  edition?: { id: number; hash: string; algorithm: number } | null;
};
export type Entry = {
  author?: string;
  id: string;
  version: number;
  title: string;
  created: string;
  official: number;
  live: number;
  payload: Field | Scenario;
};
const endpoint = "/api/battle-catalog";
async function json(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok)
    throw Error(
      res.status === 401
        ? "Войдите в аккаунт для работы с личным каталогом"
        : data.error || "Каталог недоступен",
    );
  return data;
}
export function Preview({
  field,
  units,
  place,
  horses,
  paths,
}: {
  field: Field;
  units: Unit[];
  horses?: Record<string, string>;
  paths?: { from: string; to: string; attack: boolean }[];
  place?: (cell: string) => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const cells = useMemo(
    () =>
      [...standardBoard, ...(field.extra ?? [])].map((k, i) => ({
        ...geometry(k),
        key: k,
        t: field.cells[i],
        tile: texture(field.cells[i], k),
      })),
    [field],
  );
  const roads = useMemo(() => {
    const path = new Map(
      cells.filter((c) => c.t === "path").map((c) => [c.key, c]),
    );
    return new Map(
      Array.from(path.values()).map((c) => [
        c.key,
        neighbours(c.col, c.row)
          .map((k) => {
            const other = path.get(k);
            return other
              ? "M0 0L" + (other.x - c.x) / 2 + " " + (other.y - c.y) / 2
              : "";
          })
          .join(""),
      ]),
    );
  }, [cells]);
  const b = useMemo(() => boundsOf(cells), [cells]);
  const positions = new Map(units.map((u) => [u.cell, u]));
  return (
    <svg
      aria-label="Миниатюра поля"
      viewBox={[b.x, b.y, b.width, b.height].join(" ")}
      style={{
        width: "100%",
        maxHeight: "60dvh",
        cursor: place ? "crosshair" : "default",
      }}
    >
      <defs>
        {Array.from(new Set(cells.map((c) => c.tile))).map((t) => (
          <pattern
            key={t}
            id={id + t}
            patternUnits="userSpaceOnUse"
            x={-40}
            y={-40}
            width={80}
            height={80}
          >
            <rect
              width={80}
              height={80}
              fill={
                "var(--map-" + cells.find((c) => c.tile === t)!.t + ",#615737)"
              }
            />
            <image
              href={root + "textures/" + t + ".webp"}
              width={80}
              height={80}
            />
          </pattern>
        ))}
      </defs>
      {cells.map((c) => {
        const u = positions.get(c.key),
          mark = field.marks?.[c.key];
        return (
          <g
            key={c.key}
            transform={"translate(" + c.x + " " + c.y + ")"}
            data-preview={c.key}
            onClick={() => place?.(c.key)}
          >
            <polygon
              points={hexPoints(40)}
              fill={"url(#" + id + c.tile + ")"}
              stroke={
                mark?.kind === "red"
                  ? "#ef7373"
                  : mark?.kind === "blue"
                    ? "#76afff"
                    : "#29251d"
              }
              strokeWidth={mark ? 5 : 1}
            />
            {c.t === "path" &&
              (roads.get(c.key) ? (
                <path
                  d={roads.get(c.key)}
                  stroke="#d3a877"
                  strokeWidth={8}
                  strokeLinecap="round"
                  fill="none"
                />
              ) : (
                <circle r={8} fill="#dfb880" />
              ))}
            {u && (
              <Counter
                code={u.code ?? u.troop}
                side={u.side}
                angle={u.facing}
                {...u.info}
              />
            )}
            {horses?.[c.key] && <Horses occupied={!!u} />}
            <title>
              {c.key +
                " " +
                (mark?.text || "") +
                (u ? " · " + u.troop + " · " + u.facing + "°" : "")}
            </title>
          </g>
        );
      })}
      {paths?.map(({ from, to, attack }, i) => {
        const a = geometry(from),
          b = geometry(to),
          color = attack ? "#ff7662" : "#fff0a9";
        return (
          <g
            pointerEvents="none"
            key={i}
            stroke={color}
            fill="none"
            strokeWidth={6}
          >
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              strokeDasharray={attack ? undefined : "10 5"}
            />
            <circle cx={b.x} cy={b.y} r={32} />
          </g>
        );
      })}
    </svg>
  );
}
export function Catalog({
  field,
  open,
}: {
  field: Field;
  open: (f: Field) => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, show] = useState(false),
    [items, list] = useState<Entry[]>([]),
    [scope, filter] = useState("public"),
    [sort, order] = useState("date"),
    [search, find] = useState(""),
    [page, offset] = useState(0),
    [more, next] = useState(false),
    [history, versions] = useState(""),
    [kind, category] = useState("field"),
    [selected, pick] = useState<Entry>(),
    [revision, refresh] = useState(0),
    [admin, grant] = useState(false),
    [status, tell] = useState(""),
    [busy, lock] = useState(false);
  const [scene, edit] = useState<Scenario>(),
    [edition, rules] = useState<Edition | null | undefined>(),
    [side, team] = useState<Unit["side"]>("blue"),
    [troop, choose] = useState(""),
    [facing, rotate] = useState(0),
    [title, rename] = useState("");
  const troops = (edition?.rules ?? defaults).troops.filter(
    (t) => t.cost !== null,
  );
  const current =
    scene?.field ??
    (selected
      ? "units" in selected.payload
        ? selected.payload.field
        : selected.payload
      : field);
  function reset() {
    pick(undefined);
    edit(undefined);
    versions("");
    offset(0);
    tell("");
  }
  useEffect(() => {
    if (!visible) return;
    let active = true;
    const ctrl = new AbortController();
    list([]);
    next(false);
    const timer = setTimeout(
      () =>
        json(
          endpoint +
            "?" +
            new URLSearchParams({
              scope,
              kind,
              sort,
              offset: String(page),
              ...(history ? { id: history } : { search }),
            }),
          { signal: ctrl.signal },
        )
          .then((d) => {
            if (active) {
              list(d.items);
              next(d.more);
              grant(d.admin);
            }
          })
          .catch((e) => {
            if (active) tell(e.message);
          }),
      160,
    );
    return () => {
      active = false;
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [visible, scope, kind, sort, page, history, search, revision]);
  function select(e: Entry) {
    pick(e);
    rename(e.title);
    tell("");
    edit("units" in e.payload ? e.payload : undefined);
  }
  function start() {
    if (!selected || !("cells" in selected.payload)) return;
    edit({
      name: "Новый сценарий",
      type: "fixed",
      description: "",
      field: selected.payload,
      fieldVersion: selected.version,
      fieldId: selected.id,
      units: [],
    });
    pick(undefined);
  }
  function place(cell: string) {
    if (!scene || scene.type === "muster") return;
    const exists = scene.units.some((u) => u.cell === cell);
    const id = troop || troops[0]?.id;
    if (id)
      edit({
        ...scene,
        units: exists
          ? scene.units.filter((u) => u.cell !== cell)
          : [...scene.units, { cell, side, troop: id, facing }],
      });
  }
  async function save(
    action: string,
    mode: "new" | "update" | "official" | "copy" | "rename" = "update",
  ) {
    const update = mode === "update" || mode === "rename";
    const k = scene ? "scenario" : "field";
    let payload: unknown =
      (mode === "rename" || mode === "copy") && selected
        ? { ...selected.payload, name: title }
        : action === "publish"
          ? selected?.payload
          : field;
    if (scene) {
      const { name, description, type, fieldId, fieldVersion, units } = scene;
      payload = { name, description, type, fieldId, fieldVersion, units };
    }
    if (
      action === "publish" &&
      scene?.type === "muster" &&
      capacities(scene.field, edition?.rules ?? defaults).includes(0)
    ) {
      alert("Разметьте проходимые зоны для обеих сторон");
      return;
    }
    if (
      action === "publish" &&
      !confirm("Опубликовать эту редакцию для всех игроков?")
    )
      return;
    if (action === "archive" && !confirm("Убрать запись из каталога в архив?"))
      return;
    if (
      mode === "update" &&
      action === "save" &&
      !scene &&
      !confirm(
        "Записать текущее поле редактора как новую версию «" +
          selected?.title +
          "»?",
      )
    )
      return;
    lock(true);
    try {
      const result = await json(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: k,
          action,
          revision: update ? selected?.version : 0,
          id: update ? selected?.id : undefined,
          official: mode === "official",
          ...(scene ? { expectedEdition: edition?.id ?? null } : {}),
          payload,
        }),
      });
      reset();
      find("");
      category(k);
      filter("mine");
      refresh((n) => n + 1);
      tell("Сохранена версия " + result.version);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function launch(entry: Entry) {
    const data = entry.payload;
    if (!("units" in data) || (!edition && edition !== null)) return;
    if (
      data.edition?.id !== edition?.id ||
      data.edition?.hash !== edition?.hash ||
      data.edition?.algorithm !== edition?.rules.algorithm
    ) {
      tell(
        "Для запуска нужна закреплённая редакция. Подмена правилами другой версии запрещена.",
      );
      return;
    }
    if (
      !confirm(
        "Начать сохранённую версию сценария? Текущая тренировка будет заменена.",
      )
    )
      return;
    try {
      launchCatalog(
        {
          id: entry.id,
          version: entry.version,
          name: data.name,
          fieldId: data.fieldId,
          fieldVersion: data.fieldVersion,
          units: data.units,
        },
        data.field,
        edition,
      );
      dialog.current?.close();
      location.hash = "#/active-battle";
    } catch (e) {
      tell((e as Error).message);
    }
  }
  const editable = selected && scope === "mine" && !history;
  return (
    <>
      <button
        onClick={() => {
          reset();
          show(true);
          dialog.current?.showModal();
          rules(undefined);
          choose("");
          void json("/api/battle-rules")
            .then(rules)
            .catch(() => tell("Не удалось загрузить устав"));
        }}
      >
        Каталог
      </button>
      <dialog className={css.book} ref={dialog} onClose={() => show(false)}>
        {visible && (
          <fieldset disabled={busy}>
            <header>
              <strong>Карты и сценарии</strong>
              <button onClick={() => dialog.current?.close()}>Закрыть</button>
            </header>
            <div className={css.bar}>
              <select
                aria-label="Раздел каталога"
                value={kind}
                onChange={(e) => {
                  reset();
                  category(e.target.value);
                }}
              >
                <option value="field">Поля</option>
                <option value="scenario">Сценарии</option>
              </select>
              <select
                aria-label="Доступ"
                value={scope}
                onChange={(e) => {
                  reset();
                  filter(e.target.value);
                }}
              >
                <option value="public">Общедоступные</option>
                <option value="mine">Мои и служебные</option>
                <option value="archive">Архив</option>
              </select>
              {history ? (
                <button onClick={reset}>← Из истории</button>
              ) : (
                <>
                  <input
                    aria-label="Поиск по названию"
                    placeholder="Часть названия"
                    value={search}
                    onChange={(e) => {
                      reset();
                      find(e.target.value);
                    }}
                  />
                  <select
                    aria-label="Сортировка"
                    value={sort}
                    onChange={(e) => {
                      reset();
                      order(e.target.value);
                    }}
                  >
                    <option value="date">Сначала новые</option>
                    <option value="name">По названию</option>
                  </select>
                </>
              )}
            </div>
            <p role="status">{status}</p>
            <div className={css.columns}>
              <section>
                {items.length === 0 && <p>Нет записей для показа</p>}
                {items.map((e) => (
                  <button
                    key={e.id + e.version}
                    aria-pressed={selected === e}
                    onClick={() => select(e)}
                  >
                    {e.title}
                    <small>
                      № {e.version} ·{" "}
                      {e.live
                        ? "Опубликовано"
                        : e.official
                          ? "Служебное"
                          : "Личное"}{" "}
                      · {e.created.slice(0, 10)}
                    </small>
                  </button>
                ))}
                <div className={css.bar}>
                  {page > 0 && (
                    <button onClick={() => offset(page - 12)}>Назад</button>
                  )}
                  {more && (
                    <button onClick={() => offset(page + 12)}>Далее</button>
                  )}
                </div>
              </section>
              <section>
                <strong>
                  {current.name} · {current.cells.length} гекс.
                </strong>
                <Preview
                  field={current}
                  units={
                    scene?.units.map((u) => ({
                      ...u,
                      code:
                        troops.find((t) => t.id === u.troop)?.base || u.troop,
                    })) ?? []
                  }
                  place={scene ? place : undefined}
                />
                <div className={css.bar}>
                  {selected && (
                    <button
                      onClick={() => {
                        if (open(structuredClone(current)))
                          dialog.current?.close();
                      }}
                    >
                      Открыть поле
                    </button>
                  )}
                  {selected && scope !== "public" && !history && (
                    <button
                      onClick={() => {
                        versions(selected.id);
                        offset(0);
                        pick(undefined);
                        edit(undefined);
                      }}
                    >
                      История
                    </button>
                  )}
                  {selected && scope === "archive" && !history && (
                    <button onClick={() => save("restore")}>
                      Восстановить
                    </button>
                  )}
                  {editable && (
                    <button onClick={() => save("archive")}>В архив</button>
                  )}
                  {!scene && selected && scope !== "archive" && (
                    <button onClick={start}>Создать сценарий</button>
                  )}
                </div>
              </section>
              <section>
                {scene ? (
                  <>
                    <strong>Конструктор · поле № {scene.fieldVersion}</strong>
                    <input
                      aria-label="Название сценария"
                      maxLength={64}
                      value={scene.name}
                      onChange={(e) => edit({ ...scene, name: e.target.value })}
                    />
                    <textarea
                      aria-label="Описание"
                      placeholder="Описание"
                      maxLength={1200}
                      value={scene.description}
                      onChange={(e) =>
                        edit({ ...scene, description: e.target.value })
                      }
                    />
                    <select
                      aria-label="Тип сценария"
                      value={scene.type}
                      onChange={(e) => {
                        const type = e.target.value as Scenario["type"];
                        if (
                          type === "muster" &&
                          scene.units.length &&
                          !confirm("Очистить расстановку для сбора?")
                        )
                          return;
                        edit({
                          ...scene,
                          type,
                          units: type === "muster" ? [] : scene.units,
                        });
                      }}
                    >
                      {Object.entries(types).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <small>
                      При записи ·{" "}
                      {edition === undefined
                        ? "загрузка"
                        : edition
                          ? "устав № " + edition.id
                          : "прототип"}
                    </small>
                    {selected &&
                      "units" in selected.payload &&
                      selected.payload.type !== "muster" &&
                      scope !== "archive" && (
                        <button
                          disabled={edition === undefined}
                          onClick={() => launch(selected)}
                        >
                          Запустить сохранённый бой
                        </button>
                      )}
                    {scene.type !== "muster" && (
                      <>
                        <select
                          aria-label="Сторона"
                          value={side}
                          onChange={(e) => team(e.target.value as Unit["side"])}
                        >
                          <option value="blue">Синие</option>
                          <option value="red">Красные</option>
                        </select>
                        <select
                          aria-label="Тип отряда"
                          value={troop}
                          onChange={(e) => choose(e.target.value)}
                        >
                          {troops.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Направление"
                          value={facing}
                          onChange={(e) => rotate(+e.target.value)}
                        >
                          {[0, 60, 120, 180, 240, 300].map((a) => (
                            <option key={a} value={a}>
                              {a}°
                            </option>
                          ))}
                        </select>
                        <small>
                          Нажмите на гекс для размещения. Повторное нажатие
                          убирает отряд. Стоимость по текущему каталогу.
                        </small>
                        {["blue", "red"].map((k) => {
                          const army = scene.units.filter((u) => u.side === k);
                          return (
                            <details key={k}>
                              <summary>
                                {k === "blue" ? "Синие" : "Красные"} ·{" "}
                                {army.length} ·{" "}
                                {army
                                  .reduce(
                                    (n, u) =>
                                      n +
                                      (troops.find((t) => t.id === u.troop)
                                        ?.cost ?? 0),
                                    0,
                                  )
                                  .toLocaleString("ru-RU")}{" "}
                                зол.
                              </summary>
                              {army.map((u) => (
                                <small key={u.cell}>
                                  {u.cell} ·{" "}
                                  {troops.find((t) => t.id === u.troop)?.name ??
                                    "Нет в уставе"}{" "}
                                  · {u.facing}°
                                </small>
                              ))}
                            </details>
                          );
                        })}
                      </>
                    )}
                    <button
                      disabled={edition === undefined}
                      onClick={() => save("save", "new")}
                    >
                      Сохранить личную копию
                    </button>
                    {admin && (
                      <button
                        disabled={edition === undefined}
                        onClick={() => save("save", "official")}
                      >
                        Создать служебную копию
                      </button>
                    )}
                    {editable && (
                      <button
                        disabled={edition === undefined}
                        onClick={() => save("save")}
                      >
                        Новая редакция
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <strong>Поле в редакторе</strong>
                    <small>{field.name}</small>
                    <button onClick={() => save("save", "new")}>
                      Сохранить как личное
                    </button>
                    {admin && (
                      <button onClick={() => save("save", "official")}>
                        Создать служебное
                      </button>
                    )}
                    {selected && (
                      <>
                        <strong>Выбранная версия</strong>
                        <input
                          aria-label="Новое название"
                          maxLength={40}
                          value={title}
                          onChange={(e) => rename(e.target.value)}
                        />
                        <button onClick={() => save("save", "copy")}>
                          Создать копию
                        </button>
                        {editable && (
                          <>
                            <button onClick={() => save("save", "rename")}>
                              Переименовать
                            </button>
                            <button onClick={() => save("save")}>
                              Обновить из редактора
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
                {editable && !!selected.official && admin && (
                  <button
                    disabled={!!scene && edition === undefined}
                    onClick={() => save("publish")}
                  >
                    Опубликовать {scene ? "сценарий" : "выбранное поле"}
                  </button>
                )}
              </section>
            </div>
          </fieldset>
        )}
      </dialog>
    </>
  );
}
