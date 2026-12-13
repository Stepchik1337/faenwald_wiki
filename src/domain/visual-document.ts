import { Schema, type Node as PMNode, type Mark } from "prosemirror-model";
import { bulletList, orderedList, listItem } from "prosemirror-schema-list";
import type {
  RootContent,
  PhrasingContent,
  BlockContent,
  Heading,
} from "mdast";
import stringify from "remark-stringify";
import { parser, ink } from "./rich-text";
import { imageSource, imageOptions } from "./article-images";
import { wikiTokens } from "./content";

const writer = parser().use(stringify, {
  bullet: "-",
  emphasis: "*",
  fences: true,
});
export const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "inline*",
      toDOM: () => ["p", 0],
      parseDOM: [{ tag: "p" }],
    },
    heading: {
      group: "block",
      content: "inline*",
      defining: true,
      attrs: { depth: { default: 2 } },
      toDOM: (n) => ["h" + n.attrs.depth, 0],
      parseDOM: [1, 2, 3, 4, 5, 6].map((depth) => ({
        tag: "h" + depth,
        attrs: { depth },
      })),
    },
    blockquote: {
      group: "block",
      content: "block+",
      toDOM: () => ["blockquote", 0],
      parseDOM: [{ tag: "blockquote" }],
    },
    ordered: { ...orderedList, group: "block", content: "item+" },
    bullet: { ...bulletList, group: "block", content: "item+" },
    item: { ...listItem, content: "paragraph block*" },
    text: { group: "inline" },
    br: {
      group: "inline",
      inline: true,
      toDOM: () => ["br"],
      parseDOM: [{ tag: "br" }],
    },
    image: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: { url: {}, alt: {}, title: {} },
      toDOM: (n) => {
        const { layout, size, caption } = imageOptions(n.attrs.title);
        return [
          "span",
          {
            class: "article-image image-" + layout + " image-" + size,
            title: "Нажмите для настройки",
          },
          ["img", { src: imageSource(n.attrs.url) || "", alt: n.attrs.alt }],
          ["span", { class: "article-image-caption" }, caption],
        ];
      },
    },
    wiki: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: { raw: {}, label: {} },
      toDOM: (n) => ["span", { class: "visual-wiki" }, n.attrs.label],
    },
    literal: {
      inline: true,
      group: "inline",
      atom: true,
      attrs: { raw: {} },
      toDOM: (n) => ["code", n.attrs.raw],
    },
    preserved: {
      group: "block",
      atom: true,
      attrs: { raw: {} },
      toDOM: (n) => ["pre", n.attrs.raw],
    },
  },
  marks: {
    link: {
      attrs: { url: {}, title: { default: null } },
      excludes: "ink link",
      toDOM: (m) => ["span", { class: "visual-wiki", title: m.attrs.url }, 0],
    },
    ink: {
      attrs: { font: {}, color: {} },
      excludes: "link ink",
      toDOM: (m) => [
        "span",
        {
          "data-script": m.attrs.font,
          style: m.attrs.color === "auto" ? "" : "color:#" + m.attrs.color,
        },
        0,
      ],
    },
    strong: {
      toDOM: () => ["strong", 0],
      parseDOM: [{ tag: "b" }, { tag: "strong" }],
    },
    emphasis: {
      toDOM: () => ["em", 0],
      parseDOM: [{ tag: "i" }, { tag: "em" }],
    },
    delete: { toDOM: () => ["s", 0], parseDOM: [{ tag: "s" }, { tag: "del" }] },
    inlineCode: {
      code: true,
      toDOM: () => ["code", 0],
      parseDOM: [{ tag: "code" }],
    },
  },
});
const { nodes, marks } = schema;
export function readDocument(source: string) {
  function raw(n: RootContent) {
    return source.slice(n.position?.start.offset, n.position?.end.offset);
  }
  function inline(n: PhrasingContent, set: readonly Mark[] = []): PMNode[] {
    switch (n.type) {
      case "text":
        return n.value
          .split(/(\[\[[^\]\n]+\]\])/g)
          .filter(Boolean)
          .map((part) => {
            const wiki = wikiTokens(part)[0];
            return wiki
              ? nodes.wiki.create({ raw: part, label: wiki.label }, null, set)
              : schema.text(part, set);
          });
      case "break":
        return [nodes.br.create()];
      case "image":
        return [
          nodes.image.create(
            { url: n.url, alt: n.alt || "", title: n.title || null },
            null,
            set,
          ),
        ];
      case "inlineCode":
        return [schema.text(n.value, marks.inlineCode.create().addToSet(set))];
      case "link":
      case "strong":
      case "delete":
      case "emphasis": {
        const style = n.type === "link" ? ink(n.url) : undefined;
        const mark =
          n.type === "link"
            ? style
              ? marks.ink.create(style)
              : marks.link.create({ url: n.url, title: n.title || null })
            : marks[n.type].create();
        return n.children.flatMap((child) => inline(child, mark.addToSet(set)));
      }
      default:
        return [nodes.literal.create({ raw: raw(n) }, null, set)];
    }
  }
  function block(n: RootContent): PMNode {
    switch (n.type) {
      case "paragraph":
      case "heading":
        return nodes[n.type].create(
          n.type === "heading" ? { depth: n.depth } : null,
          n.children.flatMap((child) => inline(child)),
        );
      case "blockquote":
        if (n.children.length)
          return nodes.blockquote.create(null, n.children.map(block));
        break;
      case "list":
        if (
          n.children.every(
            (item) =>
              item.checked == null && item.children[0]?.type === "paragraph",
          )
        )
          return (n.ordered ? nodes.ordered : nodes.bullet).create(
            n.ordered ? { order: n.start ?? 1 } : null,
            n.children.map((item) =>
              nodes.item.create(null, item.children.map(block)),
            ),
          );
    }
    return nodes.preserved.create({ raw: raw(n) });
  }
  const blocks = parser.parse(source).children.map(block);
  return nodes.doc.create(
    null,
    blocks.length ? blocks : [nodes.paragraph.create()],
  );
}

// Group neighbouring spans before emitting Markdown so nested emphasis stays balanced.
function spans(parts: readonly PMNode[], depth = 0): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (let i = 0; i < parts.length;) {
    const node = parts[i++],
      mark = node.marks[depth];
    if (mark) {
      const start = i - 1;
      while (i < parts.length && parts[i].marks[depth]?.eq(mark)) i++;
      const a = mark.attrs;
      if (mark.type === marks.inlineCode) {
        out.push({
          type: "inlineCode",
          value: parts
            .slice(start, i)
            .map((p) => p.textContent)
            .join(""),
        });
        continue;
      }
      const children = spans(parts.slice(start, i), depth + 1);
      if (mark.type === marks.link || mark.type === marks.ink)
        out.push({
          type: "link",
          url: a.url ?? "#fw-" + a.font + "-" + a.color,
          title: a.title,
          children,
        });
      else
        out.push({
          type: mark.type.name as "strong" | "emphasis" | "delete",
          children,
        });
    } else if (node.isText) out.push({ type: "text", value: node.text! });
    else if (node.type === nodes.br) out.push({ type: "break" });
    else if (node.type === nodes.image)
      out.push({
        type: "image",
        url: node.attrs.url,
        title: node.attrs.title,
        alt: node.attrs.alt,
      });
    else out.push({ type: "html", value: node.attrs.raw });
  }
  return out;
}
function blockValue(n: PMNode): BlockContent {
  const children = n.content.content;
  switch (n.type.name) {
    case "paragraph":
      return { type: "paragraph", children: spans(children) };
    case "heading":
      return {
        type: "heading",
        depth: n.attrs.depth as Heading["depth"],
        children: spans(children),
      };
    case "blockquote":
      return { type: "blockquote", children: children.map(blockValue) };
    case "ordered":
    case "bullet":
      return {
        type: "list",
        ordered: n.type === nodes.ordered,
        start: n.attrs.order,
        spread: false,
        children: children.map((item) => ({
          type: "listItem",
          spread: false,
          children: item.content.content.map(blockValue),
        })),
      };
    default:
      return { type: "html", value: n.attrs.raw };
  }
}
export function writeDocument(doc: PMNode) {
  return writer
    .stringify({ type: "root", children: doc.content.content.map(blockValue) })
    .replace(/\n$/, "");
}
