import { paintField, tools } from "../../state/field-tools";
import { Swatch } from "../../hex/Landscape";
import { hexPoints, HEX_SIZE } from "../../hex/hex-layout";
import { changeField } from "../../state/battle-state";
import { useRef, useState, useMemo } from "react";
import { HexCanvas, type HexCanvasHandle } from "../../hex/HexCanvas";
import { HexGridLayer } from "../../hex/HexGridLayer";
import {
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
  const [tool, setTool] = useState<keyof typeof tools>("single");
  const [brush, setBrush] = useState<Terrain>("path");
  const [status, setStatus] = useState("");
  const [name, setName] = useState(draft.name);
  const [expand, setExpand] = useState(false);
  const cells = grid.cells;
  const edge = useMemo(() => (expand ? frontier(cells) : []), [expand, cells]);
  const world = useMemo(
    () => (expand ? boundsOf([...cells, ...edge]) : grid.bounds),
    [expand, cells, edge],
  );
  function show(next: Field) {
    updateHistory({ back: undo.length, forward: redo.length });
    draft = next;

    setName(next.name);
    setStatus("Поле применено к тренировке");
  }
  function change(next: Field) {
    if (!changeField(next)) return;
    undo = [...undo.slice(-99), draft];
    redo = [];
    show(next);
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
      <div className={styles.tools}>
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
            change({ name: "Новое поле", cells: standard.map(() => "plain") })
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
              if (f.size > 65536) throw Error();
              const field = JSON.parse(await f.text());
              if (!valid(field)) throw Error();
              change({
                name: field.name,
                cells: field.cells,
                extra: field.extra,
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
      <div className={styles.canvas}>
        <HexCanvas
          handleRef={camera}
          world={world}
          overview
          onCellClick={(key) => {
            if (expand && edge.some((c) => c.key === key)) {
              const extra = draft.extra ?? [];
              if (extra.length >= MAX_EXTRA) {
                setStatus("Лимит дополнительных гексов достигнут");
                return;
              }
              change({
                name,
                cells: [...draft.cells, brush],
                extra: [...extra, key],
              });
              return;
            }
            const i = grid.cells.findIndex((c) => c.key === key);
            if (i < 0) return;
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
          <HexGridLayer>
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
        </HexCanvas>
      </div>
      <small role="status">
        {cells.length} гекс. ·{" "}
        {expand
          ? "Нажмите + на краю поля. Новый гекс получит выбранную местность."
          : "Выберите местность и нажмите на гекс."}{" "}
        {status}
      </small>
    </div>
  );
}
