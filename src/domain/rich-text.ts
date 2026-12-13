import { unified } from "unified";
import parse from "remark-parse";
import gfm from "remark-gfm";
import math from "remark-math";
import { toString } from "mdast-util-to-string";
import { headingId, mapWikiLinks, wikiTokens } from "./content";

export const fonts = {
  standard: "Основной",
  kurale: "Kurale",
  cormorant: "Cormorant Garamond",
  old: "Old Standard TT",
};
export function ink(url: string) {
  const match =
    /^#fw-(standard|kurale|cormorant|old)-(auto|[a-fA-F0-9]{6})$/.exec(url);
  if (match) return { font: match[1], color: match[2] };
}
export const parser = unified().use(parse).use(gfm).use(math);
export function outline(source: string, prefix = "") {
  const used = new Set<string>();
  return parser.parse(source).children.flatMap((node) => {
    if (node.type !== "heading" || node.depth > 3) return [];
    const label = mapWikiLinks(
      toString(node),
      (raw) => wikiTokens(raw)[0]?.label || raw,
    );
    const base = prefix + (headingId(label) || "section");
    let id = base;
    for (let i = 2; used.has(id); i++) id = base + "-" + i;
    used.add(id);
    return [{ label, id, level: node.depth, line: node.position?.start.line }];
  });
}
