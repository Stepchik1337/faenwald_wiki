import { useRef, useState } from "react";
import { HexCanvas, type HexCanvasHandle } from "../../hex/HexCanvas";
import { HexGridLayer } from "../../hex/HexGridLayer";
import {
  grid,
  palette,
  standard,
  terrainNames,
  type Terrain,
} from "../../state/grid-state";
import styles from "./hex-grid-page.module.css";

type Field = { name: string; cells: Terrain[] };
const storage = "faenwald.fields.v1";
function valid(field: Field) {
  return (
    typeof field?.name === "string" &&
    field.name.trim().length > 0 &&
    field.name.length <= 40 &&
    Array.isArray(field.cells) &&
    field.cells.length === standard.length &&
    field.cells.every(
      (t) => typeof t === "string" && Object.hasOwn(terrainNames, t),
    )
  );
}
function library(): Field[] {
  try {
    const fields = JSON.parse(localStorage.getItem(storage) ?? "[]");
    if (Array.isArray(fields) && fields.every(valid)) return fields;
  } catch {}
  return [];
}
let draft: Field = { name: "Моё поле", cells: standard };
let undo: Field[] = [];
let redo: Field[] = [];
export function HexGridPage() {
  const [history, updateHistory] = useState({
    back: undo.length,
    forward: redo.length,
  });
  const camera = useRef<HexCanvasHandle>(null);
  const file = useRef<HTMLInputElement>(null);
  const [fields, setFields] = useState(library);
  const [brush, setBrush] = useState<Terrain>("path");
  const [status, setStatus] = useState("");
  const [name, setName] = useState(draft.name);
  function show(next: Field) {
    updateHistory({ back: undo.length, forward: redo.length });
    draft = next;
    palette.value = next.cells;
    setName(next.name);
    setStatus("Поле применено к тренировке");
  }
  function change(next: Field) {
    undo = [...undo.slice(-99), draft];
    redo = [];
    show(next);
  }
  function save() {
    const field = { name: name.trim(), cells: palette.value };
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
            draft = { ...draft, name: e.target.value };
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
              if (f.size > 10000) throw Error();
              const field = JSON.parse(await f.text());
              if (!valid(field)) throw Error();
              change({ name: field.name, cells: field.cells });
            } catch {
              setStatus("Нужен файл поля 13 × 15 из редактора");
            }
          }}
        />
      </div>
      <div className={styles.tools}>
        {(Object.keys(terrainNames) as Terrain[]).map((t) => (
          <button
            key={t}
            aria-pressed={brush === t}
            onClick={() => setBrush(t)}
          >
            <i style={{ background: "var(--map-" + t + ")" }} />
            {terrainNames[t]}
          </button>
        ))}
        <button
          disabled={!history.back}
          onClick={() => {
            redo.push(draft);
            show(undo.pop()!);
          }}
        >
          Отменить
        </button>
        <button
          disabled={!history.forward}
          onClick={() => {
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
          world={grid.bounds}
          onCellClick={(key) => {
            const cells = palette.value.map((t, i) =>
              grid.cells[i].key === key ? brush : t,
            );
            if (cells.some((t, i) => t !== palette.value[i]))
              change({ name, cells });
          }}
        >
          <HexGridLayer />
        </HexCanvas>
      </div>
      <small role="status">
        {status ||
          "13 × 15 · Выберите местность и нажмите на гекс. Перетаскивайте поле для обзора."}
      </small>
    </div>
  );
}
