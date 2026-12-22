import { parser } from "./rich-text";

export function readGrid(source: string) {
  const tree = parser.parse(source);
  const node = tree.children[0];
  if (tree.children.length !== 1 || node?.type !== "table") return null;
  const width = node.children[0].children.length;
  if (
    width > 12 ||
    node.children.length > 101 ||
    node.children.some((row) => row.children.length !== width)
  )
    return null;
  return {
    align: node.align ?? [],
    rows: node.children.map((row) =>
      row.children.map((cell) => {
        const start = cell.children.at(0)?.position?.start.offset;
        const end = cell.children.at(-1)?.position?.end.offset;
        return start === undefined || end === undefined
          ? ""
          : source.slice(start, end);
      }),
    ),
  };
}

export function writeGrid(
  rows: string[][],
  align: NonNullable<ReturnType<typeof readGrid>>["align"],
) {
  const line = (values: string[]) => "| " + values.join(" | ") + " |";
  const edges = rows[0].map((_, i) =>
    align[i] === "center"
      ? ":---:"
      : align[i] === "right"
        ? "---:"
        : align[i] === "left"
          ? ":---"
          : "---",
  );
  const lines = rows.map((row) =>
    line(
      row.map((value) =>
        value
          .replace(
            /(\\*)\|/g,
            (_, slashes: string) =>
              slashes + (slashes.length % 2 ? "|" : "\\|"),
          )
          .replace(/[\r\n]/g, " ")
          .trim(),
      ),
    ),
  );
  lines.splice(1, 0, line(edges));
  return lines.join("\n");
}
