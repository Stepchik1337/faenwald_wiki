export type Selection = { start: number; end: number };
export type Edit = { text: string; selection: Selection };
export type TextFormat =
  "heading" | "bold" | "italic" | "strike" | "list" | "numbered" | "quote";
export function replaceSelection(
  text: string,
  selection: Selection,
  value: string,
): Edit {
  const start = Math.max(0, Math.min(selection.start, text.length)),
    end = Math.max(start, Math.min(selection.end, text.length));
  return {
    text: text.slice(0, start) + value + text.slice(end),
    selection: { start: start + value.length, end: start + value.length },
  };
}
export function formatSelection(
  text: string,
  selection: Selection,
  format: TextFormat,
): Edit {
  const start = Math.max(0, Math.min(selection.start, text.length)),
    end = Math.max(start, Math.min(selection.end, text.length));
  if (["heading", "list", "numbered", "quote"].includes(format)) {
    const first = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const stop = end > start && text[end - 1] === "\n" ? end - 1 : end;
    const newline = text.indexOf("\n", stop);
    const last = newline === -1 ? text.length : newline;
    const lines = text.slice(first, last).split("\n");
    const pattern =
      format === "heading"
        ? /^## /
        : format === "list"
          ? /^- /
          : format === "numbered"
            ? /^\d+\. /
            : /^> /;
    const remove = lines.every((line) => pattern.test(line));
    const changed = lines
      .map((line, i) => {
        if (remove) return line.replace(pattern, "");
        const clean =
          format === "heading"
            ? line.replace(/^#{1,6}\s+/, "")
            : format === "list" || format === "numbered"
              ? line.replace(/^(?:[-*+] |\d+\. )/, "")
              : line;
        return (
          (format === "heading"
            ? "## "
            : format === "list"
              ? "- "
              : format === "numbered"
                ? `${i + 1}. `
                : "> ") + clean
        );
      })
      .join("\n");
    return {
      text: text.slice(0, first) + changed + text.slice(last),
      selection: { start: first, end: first + changed.length },
    };
  }
  const marker = format === "bold" ? "**" : format === "italic" ? "*" : "~~";
  const selected = text.slice(start, end);
  const starsBefore = text.slice(0, start).match(/\*+$/)?.[0].length || 0,
    starsAfter = text.slice(end).match(/^\*+/)?.[0].length || 0;
  const selectedItalic =
    format !== "italic" ||
    ((selected.match(/^\*+/)?.[0].length || 0) % 2 === 1 &&
      (selected.match(/\*+$/)?.[0].length || 0) % 2 === 1);
  if (
    selectedItalic &&
    selected.startsWith(marker) &&
    selected.endsWith(marker) &&
    selected.length >= marker.length * 2
  ) {
    const value = selected.slice(marker.length, -marker.length);
    return {
      text: text.slice(0, start) + value + text.slice(end),
      selection: { start, end: start + value.length },
    };
  }
  if (
    (format !== "italic" || (starsBefore % 2 === 1 && starsAfter % 2 === 1)) &&
    text.slice(Math.max(0, start - marker.length), start) === marker &&
    text.slice(end, end + marker.length) === marker
  ) {
    return {
      text:
        text.slice(0, start - marker.length) +
        selected +
        text.slice(end + marker.length),
      selection: { start: start - marker.length, end: end - marker.length },
    };
  }
  const leading = selected.match(/^\s*/)?.[0] || "",
    trailing = selected.match(/\s*$/)?.[0] || "";
  const core = selected.trim();
  const value = core
    ? leading + marker + core + marker + trailing
    : selected + marker + marker;
  const offset = core
    ? leading.length + marker.length
    : selected.length + marker.length;
  return {
    text: text.slice(0, start) + value + text.slice(end),
    selection: { start: start + offset, end: start + offset + core.length },
  };
}
