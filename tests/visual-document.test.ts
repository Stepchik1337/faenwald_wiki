import { describe, it, expect } from "vitest";
import { readDocument, writeDocument } from "@/domain/visual-document";
import { ink, outline } from "@/domain/rich-text";
import { imageSource, articleImages } from "@/domain/article-images";

describe("Визуальный редактор", () => {
  it("сохраняет ссылки, иллюстрации и сложные блоки", () => {
    const source =
      '## [**Хроника**](#fw-old-ff9966)\n\n[[FW-002|Вера]] и *слово*\n\n![Герб](<#fw-webp-UklGRg==> "fw-image:right:small:foo")\n\n- Первый\n- Второй\n\n> Цитата\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n$$x = y$$\n\n`код`';
    const doc = readDocument(source);
    doc.check();
    const text = writeDocument(doc);
    expect(text).toContain("[[FW-002|Вера]]");
    expect(text).toContain("$$x = y$$");
    expect(articleImages(text)[0].data.layout).toBe("right");
    expect(readDocument(text).toJSON()).toEqual(doc.toJSON());
  });
  it("не принимает произвольные стили и активные ссылки", () => {
    expect(ink("#fw-old-abcdef;background:red")).toBeUndefined();
    expect(imageSource("javascript:alert(1)")).toBeUndefined();
    expect(imageSource("data:image/svg+xml,test")).toBeUndefined();
    expect(imageSource("#fw-webp-UklGRg==")).toBe(
      "data:image/webp;base64,UklGRg==",
    );
  });
  it("оглавление различает повторы и исключает код", () => {
    const list = outline(
      "## **Мир**\n\n### [Мир](#fw-kurale-ff0000)\n\n```\n## Код\n```",
    );
    expect(list.map((h) => h.id)).toEqual(["мир", "мир-2"]);
  });
});
