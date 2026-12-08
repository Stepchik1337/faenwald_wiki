"use client";
import {
  useRef,
  type RefObject,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  formatSelection,
  replaceSelection,
  type Selection,
  type TextFormat,
  type Edit,
} from "@/domain/markdown-editing";
type Frame = { text: string; selection: Selection };
export function useMarkdownEditor(
  area: RefObject<HTMLTextAreaElement | null>,
  text: string,
  onChange: (value: string) => void,
) {
  const range = useRef<Selection>({ start: 0, end: 0 }),
    undo = useRef<Frame[]>([]),
    redo = useRef<Frame[]>([]),
    lastTyping = useRef(0),
    known = useRef(text);
  if (known.current !== text) {
    known.current = text;
    undo.current = [];
    redo.current = [];
    lastTyping.current = 0;
  }
  function capture() {
    const el = area.current;
    if (el) range.current = { start: el.selectionStart, end: el.selectionEnd };
  }
  function restore(selection: Selection) {
    range.current = selection;
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(selection.start, selection.end);
    });
  }
  function commit(edit: Edit, remember = true) {
    if (remember && edit.text !== text) {
      undo.current.push({ text, selection: { ...range.current } });
      if (undo.current.length > 100) undo.current.shift();
      redo.current = [];
    }
    lastTyping.current = 0;
    known.current = edit.text;
    onChange(edit.text);
    restore(edit.selection);
  }
  function format(kind: TextFormat) {
    commit(formatSelection(text, range.current, kind));
  }
  function insert(value: string, selection = range.current) {
    commit(replaceSelection(text, selection, value));
  }
  function onTextChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const now = Date.now();
    if (now - lastTyping.current > 800) {
      undo.current.push({ text, selection: { ...range.current } });
      if (undo.current.length > 100) undo.current.shift();
    }
    lastTyping.current = now;
    redo.current = [];
    known.current = e.target.value;
    range.current = {
      start: e.target.selectionStart,
      end: e.target.selectionEnd,
    };
    onChange(e.target.value);
  }
  function history(back = true) {
    const from = back ? undo : redo,
      to = back ? redo : undo,
      frame = from.current.pop();
    if (!frame) return;
    to.current.push({ text, selection: { ...range.current } });
    commit(frame, false);
  }
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === "b" || key === "i") {
      e.preventDefault();
      capture();
      format(key === "b" ? "bold" : "italic");
    } else if (key === "z" || key === "y") {
      e.preventDefault();
      history(key === "z" && !e.shiftKey);
    }
  }
  return {
    capture,
    focus: () => restore(range.current),
    range,
    format,
    insert,
    onTextChange,
    onKeyDown,
    text,
    selectedText: () => text.slice(range.current.start, range.current.end),
    undo: () => history(),
    redo: () => history(false),
  };
}
