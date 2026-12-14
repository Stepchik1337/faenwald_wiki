import { capacities } from "../../state/muster";
import { defaults } from "../../state/constitution";
import { Landscape } from "../../hex/Landscape";
import { Catalog } from "./Catalog";
import type { Mark } from "../../state/grid-state";
import { paintField, tools } from "../../state/field-tools";
import { Swatch } from "../../hex/Landscape";
import { hexPoints, HEX_SIZE } from "../../hex/hex-layout";
import { changeField } from "../../state/battle-state";
import { useRef, useState, useMemo } from "react";
import { HexCanvas, type HexCanvasHandle } from "../../hex/HexCanvas";
import { HexGridLayer } from "../../hex/HexGridLayer";
import {
  neighbours,
  grid,
  field as current,
  validField as valid,
  type Field,
  frontier,
  boundsOf,
  MAX_EXTRA,
  palette,
  standard,
  terrainNames,
  type Terrain,
} from "../../state/grid-state";
import styles from "./hex-grid-page.module.css";

const storage = "faenwald.fields.v1";
function library(): Field[] {
  try {
    const fields = JSON.parse(localStorage.getItem(storage) ?? "[]");
    if (Array.isArray(fields) && fields.every(valid)) return fields;
  } catch {}
  return [];
}
let draft = current.value;
let undo: Field[] = [];
let redo: Field[] = [];
export function HexGridPage() {
  if (draft !== current.value) {
    draft = current.value;
    undo = [];
    redo = [];
  }
  const [history, updateHistory] = useState({
    back: undo.length,
    forward: redo.length,
  });
  const camera = useRef<HexCanvasHandle>(null);
  const file = useRef<HTMLInputElement>(null);
  const [fields, setFields] = useState(library);
  const [mode, mark] = useState<Mark["kind"] | "erase" | "select" | "">("");
  const [caption, label] = useState("");
  const [preview, previewMode] = useState(false),
    [hidden, hide] = useState<string[]>([]),
    [wide, spread] = useState(false);
  const layers = {
    blue: "Синие",
    red: "Красные",
    exit: "Выходы",
    wagon: "Обозы",
    label: "Подписи",
  };
  const [visible, toggle] = useState(true);
  const [selected, select] = useState<string[]>([]);
  const [tool, setTool] = useState<keyof typeof tools>("single");
  const [brush, setBrush] = useState<Terrain>("path");
  const [status, setStatus] = useState("");
  const [name, setName] = useState(draft.name);
  const [expand, setExpand] = useState(false);
  const cells = grid.cells;
  const selectedKeys = useMemo(() => new Set(selected), [selected]);
  function group(kind: Mark["kind"] | "erase") {
    const marks = { ...draft.marks };
    for (const key of selected) {
      if (kind === "erase") delete marks[key];
      else marks[key] = { kind, text: "" };
    }
    change({ ...draft, marks });
  }
  const edge = useMemo(() => (expand ? frontier(cells) : []), [expand, cells]);
  const world = useMemo(
    () => (expand ? boundsOf([...cells, ...edge]) : grid.bounds),
    [expand, cells, edge],
  );
  function show(next: Field) {
    updateHistory({ back: undo.length, forward: redo.length });
    draft = next;
    select([]);

    setName(next.name);
    setStatus("Поле применено к тренировке");
  }
  function change(next: Field) {
    if (!changeField(next)) return false;
    undo = [...undo.slice(-99), draft];
    redo = [];
    show(next);
    return true;
  }
  function save() {
    const field = { ...draft, name: name.trim() };
    if (!valid(field)) {
      setStatus("Введите название поля");
      return;
    }
    const saved = library();
    if (
      saved.some((f) => f.name === field.name) &&
      !confirm("Заменить поле «" + field.name + "»?")
    )
      return;
    const next = [field, ...saved.filter((f) => f.name !== field.name)];
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setFields(next);
      setStatus("Сохранено в этом браузере");
    } catch {
      setStatus("Не удалось сохранить. Скачайте файл.");
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify({
            name: draft.name.trim() || "Поле",
            cells: palette.value,
            extra: draft.extra,
            marks: draft.marks,
          }),
        ],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "faenwald-field.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className={styles.page}>
      {preview ? (
        <div className={styles.tools}>
          <button onClick={() => previewMode(false)}>
            Вернуться в редактор
          </button>
        </div>
      ) : (
        <>
          <div className={styles.tools}>
            <Catalog field={draft} open={change} />
            <button
              onClick={() => {
                previewMode(true);
                setExpand(false);
              }}
            >
              Вид без сетки
            </button>
            <select
              aria-label="Слой редактора"
              value={mode}
              onChange={(e) => {
                mark(e.target.value as typeof mode);
                setExpand(false);
                select([]);
                toggle(true);
              }}
            >
              <option value="">Местность</option>
              <option value="select">Выделение</option>
              <option value="blue">Синяя зона</option>
              <option value="red">Красная зона</option>
              <option value="exit">Выход</option>
              <option value="wagon">Обоз</option>
              <option value="label">Подпись</option>
              <option value="erase">Стереть метку</option>
            </select>
            {mode === "label" && (
              <input
                aria-label="Подпись"
                maxLength={32}
                value={caption}
                onChange={(e) => label(e.target.value)}
              />
            )}
            {mode === "select" && (
              <>
                <button aria-pressed={wide} onClick={() => spread(!wide)}>
                  Группа · 7 гексов
                </button>
                <button onClick={() => select([])}>Снять выделение</button>
                {(["blue", "red", "exit", "wagon", "erase"] as const).map(
                  (k) => (
                    <button
                      key={k}
                      disabled={!selected.length}
                      onClick={() => group(k)}
                    >
                      {k === "erase" ? "Стереть метки" : layers[k]}
                    </button>
                  ),
                )}
              </>
            )}
            {mode === "select" && (
              <button
                disabled={!selected.length}
                onClick={() =>
                  change({
                    ...draft,
                    cells: draft.cells.map((t, i) =>
                      selectedKeys.has(cells[i].key) ? brush : t,
                    ),
                  })
                }
              >
                Закрасить ({selected.length})
              </button>
            )}
            <button aria-pressed={visible} onClick={() => toggle(!visible)}>
              Метки
            </button>
            <select
              aria-label="Видимость слоёв"
              value=""
              onChange={(e) => {
                const k = e.target.value;
                hide(
                  hidden.includes(k)
                    ? hidden.filter((x) => x !== k)
                    : [...hidden, k],
                );
                toggle(true);
              }}
            >
              <option value="" disabled>
                Слои · {visible ? 5 - hidden.length : 0}/5
              </option>
              {Object.entries(layers).map(([k, v]) => (
                <option key={k} value={k}>
                  {hidden.includes(k) || !visible ? "Показать" : "Скрыть"} · {v}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                const [b, r] = capacities(draft, defaults);
                setStatus(
                  !valid(draft)
                    ? "Проверьте геометрию или название"
                    : "Проходимые гексы по базовым правилам · Синие " +
                        b +
                        " · Красные " +
                        r +
                        (!b || !r ? " · Разметьте обе зоны" : ""),
                );
              }}
            >
              Проверить
            </button>
            <input
              aria-label="Название поля"
              maxLength={40}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                current.value = draft = { ...draft, name: e.target.value };
              }}
            />
            <select
              aria-label="Мои поля"
              value=""
              onChange={(e) => {
                if (e.target.value) change(fields[Number(e.target.value)]);
              }}
            >
              <option value="">Мои поля ({fields.length})</option>
              {fields.map((f, i) => (
                <option key={f.name} value={i}>
                  {f.name}
                </option>
              ))}
            </select>
            <button
              onClick={() =>
                change({
                  name: "Новое поле",
                  cells: standard.map(() => "plain"),
                })
              }
            >
              Новое
            </button>
            <button
              onClick={() => change({ name: "Исходное поле", cells: standard })}
            >
              Исходное
            </button>
            <select
              aria-label="Инструмент поля"
              value={tool}
              onChange={(e) => {
                setExpand(false);
                mark("");
                select([]);
                setTool(e.target.value as keyof typeof tools);
              }}
            >
              {Object.entries(tools).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
            <button onClick={save}>Сохранить</button>
            <button onClick={download}>Скачать</button>
            <button onClick={() => file.current?.click()}>Открыть файл</button>
            <input
              hidden
              ref={file}
              type="file"
              accept=".json"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  if (f.size > 300000) throw Error();
                  const field = JSON.parse(await f.text());
                  if (!valid(field)) throw Error();
                  change({
                    name: field.name,
                    cells: field.cells,
                    extra: field.extra,
                    marks: field.marks,
                  });
                } catch {
                  setStatus("Проверьте файл поля и связность гексов");
                }
              }}
            />
          </div>
          <div className={styles.tools}>
            <button
              aria-pressed={expand}
              onClick={() => {
                mark("");
                select([]);
                setTool("single");
                setExpand(!expand);
                setStatus("");
                requestAnimationFrame(() => camera.current?.fit());
              }}
            >
              ＋ Гексы
            </button>
            {(Object.keys(terrainNames) as Terrain[]).map((t) => (
              <button
                key={t}
                aria-pressed={brush === t}
                onClick={() => setBrush(t)}
              >
                <Swatch terrain={t} />
                {terrainNames[t]}
              </button>
            ))}
            <button
              disabled={!history.back}
              onClick={() => {
                if (!changeField(undo[undo.length - 1])) return;
                redo.push(draft);
                show(undo.pop()!);
              }}
            >
              Отменить
            </button>
            <button
              disabled={!history.forward}
              onClick={() => {
                if (!changeField(redo[redo.length - 1])) return;
                undo.push(draft);
                show(redo.pop()!);
              }}
            >
              Повторить
            </button>
            <button onClick={() => camera.current?.fit()}>Центр</button>
            <a href="#/active-battle">К бою →</a>
          </div>
        </>
      )}
      <div className={styles.canvas}>
        <HexCanvas
          handleRef={camera}
          world={world}
          overview
          onCellClick={(key) => {
            if (preview) return;
            if (expand && edge.some((c) => c.key === key)) {
              const extra = draft.extra ?? [];
              if (extra.length >= MAX_EXTRA) {
                setStatus("Лимит дополнительных гексов достигнут");
                return;
              }
              change({
                ...draft,
                name,
                cells: [...draft.cells, brush],
                extra: [...extra, key],
              });
              return;
            }
            const i = grid.cells.findIndex((c) => c.key === key);
            if (i < 0) return;
            if (mode === "select") {
              const keys = wide
                ? [
                    key,
                    ...neighbours(cells[i].col, cells[i].row).filter((n) =>
                      cells.some((c) => c.key === n),
                    ),
                  ]
                : [key];
              select((a) =>
                a.includes(key)
                  ? a.filter((k) => !keys.includes(k))
                  : [...new Set([...a, ...keys])],
              );
              return;
            }
            if (mode) {
              const marks = { ...draft.marks };
              if (mode === "erase") delete marks[key];
              else {
                if (mode === "label" && !caption.trim())
                  return setStatus("Введите подпись");
                marks[key] = {
                  kind: mode,
                  text: mode === "label" ? caption.trim() : "",
                };
              }
              change({ ...draft, marks });
              return;
            }
            if (tool === "inspect") {
              setStatus(key + " · " + terrainNames[draft.cells[i]]);
              return;
            }
            try {
              const next = paintField(draft, key, brush, tool);
              if (next !== draft) change(next);
            } catch (e) {
              setStatus((e as Error).message);
            }
          }}
        >
          {preview ? (
            <Landscape />
          ) : (
            <HexGridLayer>
              {cells.map((c) => {
                const mark = draft.marks?.[c.key];
                const m =
                  visible && mark && !hidden.includes(mark.kind)
                    ? mark
                    : undefined;
                const chosen = selectedKeys.has(c.key);
                if (!m && !chosen) return null;
                const color = chosen
                  ? "#f5d399"
                  : m?.kind === "red"
                    ? "#ff7167"
                    : m?.kind === "blue"
                      ? "#6da9ff"
                      : "#e7be74";
                return (
                  <g
                    pointerEvents="none"
                    key={"mark" + c.key}
                    transform={"translate(" + c.x + " " + c.y + ")"}
                    data-mark={m?.kind}
                  >
                    <polygon
                      points={hexPoints(37)}
                      fill={color}
                      fillOpacity={0.3}
                      stroke={color}
                      strokeWidth={3}
                    />
                    <text
                      textAnchor="middle"
                      fill="white"
                      y={5}
                      fontSize={13}
                      stroke="#161616"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {m?.kind === "exit"
                        ? "Выход"
                        : m?.kind === "wagon"
                          ? "Обоз"
                          : m?.text.slice(0, 8)}
                    </text>
                    <title>{m?.text}</title>
                  </g>
                );
              })}
              {edge.map((c) => (
                <g key={c.key} transform={`translate(${c.x} ${c.y})`}>
                  <polygon
                    className={styles.edge}
                    data-cell-key={c.key}
                    data-add={c.key}
                    points={hexPoints(HEX_SIZE - 3)}
                  />
                  <text
                    pointerEvents="none"
                    textAnchor="middle"
                    y={10}
                    fontSize={34}
                    fill="#eed39a"
                  >
                    +
                  </text>
                </g>
              ))}
            </HexGridLayer>
          )}
        </HexCanvas>
      </div>
      <small hidden={preview} role="status">
        {cells.length} гекс. ·{" "}
        {expand
          ? "Нажмите + на краю поля. Новый гекс получит выбранную местность."
          : "Выберите местность и нажмите на гекс."}{" "}
        {status}
      </small>
    </div>
  );
}
