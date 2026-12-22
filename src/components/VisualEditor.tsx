"use client";
import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import {
  EditorState,
  TextSelection,
  NodeSelection,
  type Command,
} from "prosemirror-state";
import { GridPanel } from "./GridPanel";
import { readGrid } from "@/domain/wiki-table";
import { EditorView } from "prosemirror-view";
import { undo, redo, history, closeHistory } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import {
  baseKeymap,
  setBlockType,
  toggleMark,
  wrapIn,
  lift,
} from "prosemirror-commands";
import {
  wrapInList,
  splitListItem,
  liftListItem,
  sinkListItem,
} from "prosemirror-schema-list";
import { createRoot } from "react-dom/client";
import { WritingTools } from "./WritingTools";
import { FormattingToolbar } from "./FormattingToolbar";
import { Markdown, type LinkTarget } from "./Markdown";
import { useMarkdownEditor } from "./useMarkdownEditor";
import { readDocument, writeDocument, schema } from "@/domain/visual-document";
import { fonts } from "@/domain/rich-text";
import { imageOptions, type ImageToken } from "@/domain/article-images";
import type { TextFormat, Selection } from "@/domain/markdown-editing";

const { nodes, marks } = schema;
const styles = {
  bold: marks.strong,
  italic: marks.emphasis,
  strike: marks.delete,
};
function createState(value: string) {
  return EditorState.create({
    doc: readDocument(value),
    plugins: [
      history(),
      keymap({
        "Mod-b": toggleMark(marks.strong),
        "Mod-i": toggleMark(marks.emphasis),
        "Mod-z": undo,
        "Mod-y": redo,
        "Mod-Shift-z": redo,
        Enter: splitListItem(nodes.item),
        Tab: sinkListItem(nodes.item),
        "Shift-Tab": liftListItem(nodes.item),
        "Shift-Enter": (s, dispatch) => {
          dispatch?.(s.tr.replaceSelectionWith(nodes.br.create()));
          return true;
        },
      }),
      keymap(baseKeymap),
    ],
  });
}
export type VisualHandle = { insert: (syntax: string) => void };
export function VisualEditor({
  value,
  change,
  label,
  contents = false,
  targets = [],
  writing,
  limit = 200000,
  onPanel,
  disabled = false,
  ref,
}: {
  value: string;
  change: (s: string) => void;
  label: string;
  contents?: boolean;
  targets?: LinkTarget[];
  writing?: boolean;
  limit?: number;
  onPanel?: (open: boolean) => void;
  disabled?: boolean;
  ref?: Ref<VisualHandle>;
}) {
  const [grid, setGrid] = useState<{ raw: string; pos?: number } | null>(null);
  const [adding, setAdding] = useState(false),
    [tools, setTools] = useState(false);
  const mount = useRef<HTMLDivElement>(null),
    area = useRef<HTMLTextAreaElement>(null);
  const [source, setSource] = useState(false),
    [images, setImages] = useState(false),
    [error, setError] = useState("");
  const [view, setView] = useState<EditorView>();
  const [, refresh] = useState(0);
  const current = useRef(value),
    notify = useRef(change);
  notify.current = change;
  const raw = useMarkdownEditor(area, value, change);
  const range = useRef({ start: -1, end: -1 });
  const [gallery, setGallery] = useState<ImageToken[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  function panel(open: boolean) {
    setAddress(null);
    if (open && view && !source) {
      const pictures: ImageToken[] = [];
      const { doc, selection } = view.state;
      doc.descendants((node, pos) => {
        if (node.type !== nodes.image) return;
        const data = {
          url: node.attrs.url,
          alt: node.attrs.alt,
          ...imageOptions(node.attrs.title),
        };
        const raw = writeDocument(
          nodes.doc.create(null, nodes.paragraph.create(null, node)),
        );
        pictures.push({ start: pos, end: pos + node.nodeSize, raw, data });
      });
      const start = selection instanceof NodeSelection ? selection.from : -1;
      range.current = { start, end: start };
      setGallery(pictures);
    }
    setImages(open);
    onPanel?.(open);
  }
  useEffect(() => {
    if (source || !mount.current) return;
    const editor = new EditorView(mount.current, {
      state: createState(current.current),
      attributes: {
        class: "prose visual-page",
        role: "textbox",
        "aria-label": label,
        "aria-multiline": "true",
      },
      scrollMargin: writing ? { top: 135, bottom: 95, left: 0, right: 0 } : 5,
      nodeViews: {
        preserved(node) {
          const dom = document.createElement("div");
          dom.className = "visual-preserved";
          dom.title = readGrid(node.attrs.raw)
            ? "Изменить таблицу"
            : "Изменить в режиме исходного текста";
          const root = createRoot(dom);
          root.render(<Markdown source={node.attrs.raw} />);
          return {
            dom,
            ignoreMutation: () => true,
            destroy: () => queueMicrotask(() => root.unmount()),
          };
        },
      },
      handleClickOn(v, _pos, node, pos, _event, direct) {
        if (
          v.editable &&
          node.type === nodes.preserved &&
          readGrid(node.attrs.raw) &&
          !(_event.target as Element).closest("a")
        ) {
          setGrid({ raw: node.attrs.raw, pos });
          return true;
        }
        if (direct && node.type === nodes.image) {
          v.dispatch(
            v.state.tr.setSelection(NodeSelection.create(v.state.doc, pos)),
          );
          mount.current?.parentElement
            ?.querySelector<HTMLButtonElement>('[aria-label="Изображение"]')
            ?.click();
          return true;
        }
        return false;
      },
      dispatchTransaction(tr) {
        const next = editor.state.apply(tr);
        if (tr.docChanged) {
          const text = writeDocument(next.doc);
          if (text.length > limit && text.length >= current.current.length) {
            setError(
              "Превышен лимит символов. Сократите текст или вставьте изображение по ссылке.",
            );
            editor.updateState(editor.state);
            return;
          }
          setError("");
          current.current = text;
          notify.current(text);
        }
        editor.updateState(next);
        refresh((i) => i + 1);
      },
    });
    setView(editor);
    return () => {
      editor.destroy();
    };
  }, [source, label, limit, writing]);
  useEffect(() => {
    if (value !== current.current) {
      current.current = value;
      if (view && !view.isDestroyed && !source) {
        view.updateState(createState(value));
        refresh((i) => i + 1);
      }
    }
  }, [value, view, source]);
  useEffect(() => {
    if (view && !view.isDestroyed)
      view.setProps({ editable: () => !disabled && !images });
  }, [view, disabled, images]);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!writing || source || !viewport || !view) return;
    const reveal = () => {
      if (view.isDestroyed || !view.hasFocus()) return;
      const pos = view.state.selection.head;
      if (
        view.coordsAtPos(pos).bottom >
        viewport.height + viewport.offsetTop - 45
      )
        view.dispatch(view.state.tr.scrollIntoView());
    };
    viewport.addEventListener("resize", reveal);
    return () => viewport.removeEventListener("resize", reveal);
  }, [writing, source, view]);
  function run(command: Command) {
    if (!view || view.isDestroyed) return;
    command(view.state, (tr) => view.dispatch(closeHistory(tr)), view);
    view.focus();
  }
  const state = view?.state,
    sel = state?.selection;
  let activeMarks = state?.storedMarks || sel?.$from.marks() || [];
  if (sel && state && !sel.empty) {
    let found = false;
    state.doc.nodesBetween(sel.from, sel.to, (node) => {
      if (found) return false;
      if (node.isText) {
        activeMarks = node.marks;
        found = true;
      }
    });
  }
  const ink = marks.ink.isInSet(activeMarks)?.attrs;
  const depth = sel?.$from.parent.attrs.depth || 0;
  function inside(name: string) {
    if (!sel) return false;
    for (let d = sel.$from.depth; d > 0; d--)
      if (sel.$from.node(d).type.name === name) return true;
    return false;
  }
  function active(kind: string) {
    if (kind in styles && state && sel) {
      const mark = styles[kind as keyof typeof styles];
      return sel.empty
        ? !!mark.isInSet(activeMarks)
        : state.doc.rangeHasMark(sel.from, sel.to, mark);
    }
    return inside(
      (
        { list: "bullet", numbered: "ordered", quote: "blockquote" } as Record<
          string,
          string
        >
      )[kind] || kind,
    );
  }
  function heading(n: number) {
    run(
      n
        ? setBlockType(nodes.heading, { depth: n })
        : setBlockType(nodes.paragraph),
    );
  }
  function format(kind: TextFormat) {
    if (kind === "heading") heading(depth ? 0 : 2);
    else if (kind === "quote")
      run(active(kind) ? lift : wrapIn(nodes.blockquote));
    else if (kind === "list" || kind === "numbered")
      run(
        active(kind)
          ? liftListItem(nodes.item)
          : wrapInList(kind === "list" ? nodes.bullet : nodes.ordered),
      );
    else run(toggleMark(styles[kind]));
  }
  function insert(syntax: string, selection?: Selection) {
    if (source) {
      raw.insert(syntax, selection);
      return;
    }
    if (!state || !view || !sel) return;
    const tr = closeHistory(state.tr);
    if (selection) {
      const editing = selection.end > selection.start;
      const pos = editing ? selection.start : sel.from;
      if (editing) {
        if (state.doc.nodeAt(pos)?.type !== nodes.image) return;
        tr.delete(pos, selection.end);
      }
      if (syntax) {
        const image = readDocument(syntax).firstChild!.firstChild!;

        if (!editing && sel.from === 0)
          tr.insert(0, nodes.paragraph.create(null, image));
        else tr.insert(pos, image);
      }
    } else {
      const block = readDocument(syntax).firstChild!;
      tr.replaceSelectionWith(
        block.type === nodes.paragraph ? block.firstChild! : block,
        false,
      );
    }
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }
  useImperativeHandle(ref, () => ({ insert }));
  function paint(font: string, color: string) {
    if (!state || !view || !sel) return;
    const tr = closeHistory(state.tr);
    const mark = marks.ink.create({ font, color });
    if (
      (!sel.empty && state.doc.rangeHasMark(sel.from, sel.to, marks.link)) ||
      (sel.empty && marks.link.isInSet(activeMarks))
    ) {
      setError("Ссылка использует свой цвет и шрифт.");
      return;
    }
    if (sel.empty) tr.removeStoredMark(marks.ink);
    else tr.removeMark(sel.from, sel.to, marks.ink);
    if (color !== "auto" || font !== "standard") {
      if (sel.empty) tr.addStoredMark(mark);
      else tr.addMark(sel.from, sel.to, mark);
    }
    view.dispatch(tr);
    view.focus();
  }
  const font = ink?.font ?? "standard",
    color = ink?.color ?? "auto";
  const selectedText = () =>
    state && sel ? state.doc.textBetween(sel.from, sel.to, " ") : "";
  const oldLink = marks.link.isInSet(activeMarks);
  function link(remove = false) {
    if (!sel || !state || !view || address === null) return;
    const tr = closeHistory(state.tr);
    let { from, to } = sel;
    if (sel.empty && oldLink) {
      while (
        from > 0 &&
        oldLink.isInSet(state.doc.resolve(from).nodeBefore?.marks ?? [])
      )
        from--;
      while (
        to < state.doc.content.size &&
        oldLink.isInSet(state.doc.resolve(to).nodeAfter?.marks ?? [])
      )
        to++;
    }
    if (remove) tr.removeMark(from, to, marks.link);
    else {
      let url: URL;
      try {
        url = new URL(address);
        if (!["https:", "http:"].includes(url.protocol)) throw Error();
      } catch {
        setError("Укажите адрес с http:// или https://");
        return;
      }
      const mark = marks.link.create({ url: url.href });
      if (from === to)
        tr.replaceSelectionWith(schema.text(url.href, [mark]), false);
      else tr.addMark(from, to, mark);
    }
    setAddress(null);
    view.dispatch(tr);
    view.focus();
  }
  const headings: { pos: number; title: string; level: number }[] = [];
  if (contents && !source)
    state?.doc.forEach((node, pos) => {
      if (
        node.type === nodes.heading &&
        node.attrs.depth <= 3 &&
        node.textContent
      )
        headings.push({
          pos: pos + 1,
          title: node.textContent,
          level: node.attrs.depth,
        });
    });
  return (
    <div
      className="visual-editor"
      data-tools={tools || images || source}
      onKeyDownCapture={(e) => {
        if (
          writing &&
          !disabled &&
          !images &&
          (e.ctrlKey || e.metaKey) &&
          e.code === "KeyK"
        ) {
          e.stopPropagation();
          e.preventDefault();
          if (source)
            raw.insert("[" + (raw.selectedText() || "Текст") + "](https://)");
          else setAddress(oldLink?.attrs.url ?? "");
        }
      }}
    >
      {grid && (
        <GridPanel
          source={grid.raw}
          close={() => setGrid(null)}
          apply={(text) => {
            if (!view || view.isDestroyed || !view.editable) return;
            if (grid.pos === undefined) insert(text);
            else {
              const node = view.state.doc.nodeAt(grid.pos);
              if (node?.attrs.raw !== grid.raw) {
                setError("Таблица изменилась. Откройте её заново.");
                setGrid(null);
                return;
              }
              view.dispatch(
                closeHistory(view.state.tr).setNodeMarkup(grid.pos, undefined, {
                  raw: text,
                }),
              );
            }
            setGrid(null);
          }}
        />
      )}
      <div className="visual-caption">
        {writing ? (
          <button
            type="button"
            aria-expanded={tools}
            onClick={() => setTools(!tools)}
          >
            Форматирование
          </button>
        ) : (
          <strong>{label}</strong>
        )}
        <button
          type="button"
          disabled={images}
          onClick={() => {
            setAddress(null);
            setSource(!source);
            setError("");
          }}
        >
          {source ? "Вернуться к оформлению" : "‹/› Исходный текст"}
        </button>
      </div>
      {headings.length > 0 && (
        <details className="doc-toc">
          <summary>Оглавление · {headings.length}</summary>
          {headings.map((h) => (
            <button
              key={h.pos}
              type="button"
              disabled={images}
              style={{ marginInlineStart: (h.level - 1) * 12 }}
              onClick={() => {
                if (!view) return;
                view.dispatch(
                  view.state.tr
                    .setSelection(TextSelection.create(view.state.doc, h.pos))
                    .scrollIntoView(),
                );
                view.focus();
              }}
            >
              {h.title}
            </button>
          ))}
        </details>
      )}
      {writing &&
        !source &&
        !images &&
        !disabled &&
        view &&
        !view.isDestroyed &&
        sel &&
        address === null &&
        !(sel instanceof NodeSelection) &&
        (!sel.empty || !sel.$from.parent.content.size) && (
          <WritingTools view={view}>
            {!sel.empty ? (
              <>
                {(["bold", "italic", "strike"] as const).map((kind, i) => (
                  <button
                    type="button"
                    key={kind}
                    aria-label={["Жирный", "Курсив", "Зачёркнутый"][i]}
                    aria-pressed={active(kind)}
                    onClick={() => format(kind)}
                  >
                    {[<b key="b">Ж</b>, <i key="i">К</i>, <s key="s">З</s>][i]}
                  </button>
                ))}
                {[1, 2, 3].map((n) => (
                  <button type="button" key={n} onClick={() => heading(n)}>
                    H{n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setAddress(oldLink?.attrs.url ?? "")}
                >
                  Ссылка
                </button>
                <button
                  type="button"
                  aria-label="Очистить форматирование"
                  onClick={() => {
                    run((s, dispatch) => {
                      dispatch?.(
                        s.tr.removeMark(s.selection.from, s.selection.to),
                      );
                      return true;
                    });
                    heading(0);
                  }}
                >
                  Т×
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Добавить блок"
                  aria-expanded={adding}
                  onClick={() => setAdding(!adding)}
                >
                  ＋
                </button>
                {adding && (
                  <span onClick={() => setAdding(false)}>
                    {[1, 2, 3].map((n) => (
                      <button type="button" key={n} onClick={() => heading(n)}>
                        H{n}
                      </button>
                    ))}
                    <button type="button" onClick={() => format("list")}>
                      Список
                    </button>
                    <button type="button" onClick={() => format("numbered")}>
                      1.
                    </button>
                    <button type="button" onClick={() => format("quote")}>
                      Цитата
                    </button>
                    <button type="button" onClick={() => setGrid({ raw: "" })}>
                      Таблица
                    </button>
                    <button type="button" onClick={() => insert("---")}>
                      Черта
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mount.current?.parentElement
                          ?.querySelector<HTMLButtonElement>(
                            '[aria-label="Изображение"]',
                          )
                          ?.click()
                      }
                    >
                      Изображение
                    </button>
                  </span>
                )}
              </>
            )}
          </WritingTools>
        )}
      <FormattingToolbar
        editor={
          source
            ? raw
            : {
                format,
                active,
                insert,
                range,
                selectedText,
                text: value,
                focus: () => view?.focus(),
                undo: () => run(undo),
                redo: () => run(redo),
              }
        }
        targets={targets}
        gallery={source ? undefined : gallery}
        onImagePanelChange={panel}
        limit={limit}
      >
        {!source && (
          <>
            {!writing && (
              <>
                {" "}
                <button
                  type="button"
                  disabled={disabled || images}
                  onClick={() => setGrid({ raw: "" })}
                >
                  Таблица
                </button>
                <button
                  type="button"
                  disabled={disabled || images}
                  onClick={() => insert("---")}
                >
                  Разделитель
                </button>
              </>
            )}{" "}
            <select
              aria-label="Стиль абзаца"
              value={depth}
              disabled={images}
              onChange={(e) => heading(Number(e.target.value))}
            >
              <option value={0}>Абзац</option>
              {[1, 2, 3].map((i) => (
                <option key={i} value={i}>
                  Заголовок {i}
                </option>
              ))}
            </select>
            <select
              aria-label="Шрифт"
              disabled={images}
              value={font}
              onChange={(e) => paint(e.target.value, color)}
            >
              {Object.entries(fonts).map(([id, name]) => (
                <option key={id} value={id} data-script={id}>
                  {name}
                </option>
              ))}
            </select>
            <label
              title="Цвет текста"
              className="ink-picker"
              style={{
                borderBottomColor: color === "auto" ? "#d3b47a" : "#" + color,
              }}
            >
              А
              <input
                type="color"
                aria-label="Цвет текста"
                disabled={images}
                value={color === "auto" ? "#d3b47a" : "#" + color}
                onChange={(e) => paint(font, e.target.value.slice(1))}
              />
            </label>
            <button
              type="button"
              className="format-icon"
              title="Сбросить цвет и шрифт"
              aria-label="Сбросить цвет и шрифт"
              disabled={images}
              onClick={() => paint("standard", "auto")}
            >
              А×
            </button>
            <button
              type="button"
              className="format-icon"
              title="Вставить ссылку"
              aria-label="Вставить ссылку"
              disabled={images}
              onClick={() =>
                setAddress(address === null ? (oldLink?.attrs.url ?? "") : null)
              }
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M10 14l4-4M7 11l-2 2a4 4 0 0 0 6 6l3-3M17 13l2-2a4 4 0 0 0-6-6l-3 3" />
              </svg>
            </button>
          </>
        )}
      </FormattingToolbar>
      {address !== null && (
        <div className="visual-address">
          <input
            autoFocus
            aria-label="Адрес ссылки"
            placeholder="https://"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                link();
              }
              if (e.key === "Escape") {
                e.stopPropagation();
                setAddress(null);
                view?.focus();
              }
            }}
          />
          <button type="button" onClick={() => link()}>
            Применить
          </button>
          {oldLink && (
            <button type="button" onClick={() => link(true)}>
              Снять ссылку
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAddress(null);
              setError("");
              view?.focus();
            }}
          >
            Отмена
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {source ? (
        <textarea
          rows={14}
          ref={area}
          aria-label={label}
          value={value}
          readOnly={images || disabled}
          onSelect={raw.capture}
          onBlur={raw.capture}
          onChange={raw.onTextChange}
          onKeyDown={raw.onKeyDown}
          maxLength={Number.isFinite(limit) ? limit : undefined}
        />
      ) : (
        <div ref={mount} />
      )}
    </div>
  );
}
