import { describe, it, expect } from "vitest";
import {
  formatSelection,
  replaceSelection,
} from "../src/domain/markdown-editing";
import {
  articleImages,
  imageMarkdown,
  imageOptions,
  articleImageSchema,
} from "../src/domain/article-images";
describe("selection formatting preserves the author’s text", () => {
  it("applies a heading to the selected paragraph instead of replacing it", () => {
    expect(
      formatSelection("Мой заголовок", { start: 0, end: 13 }, "heading").text,
    ).toBe("## Мой заголовок");
    expect(
      formatSelection(
        "До\nМой заголовок\nПосле",
        { start: 5, end: 9 },
        "heading",
      ).text,
    ).toBe("До\n## Мой заголовок\nПосле");
  });
  it("wraps only the selected word, preserves spaces and toggles the same style", () => {
    const text = "До важное после";
    const bold = formatSelection(text, { start: 3, end: 9 }, "bold");
    expect(bold.text).toBe("До **важное** после");
    expect(formatSelection(bold.text, bold.selection, "bold").text).toBe(text);
    expect(
      formatSelection("  слово  ", { start: 0, end: 9 }, "italic").text,
    ).toBe("  *слово*  ");
    expect(formatSelection("   ", { start: 0, end: 3 }, "bold").text).toBe(
      "   ****",
    );
  });
  it("combines bold and italic without destroying the other style", () => {
    const bold = formatSelection("слово", { start: 0, end: 5 }, "bold");
    const both = formatSelection(bold.text, bold.selection, "italic");
    expect(both.text).toBe("***слово***");
    expect(formatSelection(both.text, both.selection, "italic").text).toBe(
      "**слово**",
    );
  });
  it("formats all selected lines and preserves the unselected trailing paragraph", () => {
    const text = "Первый\nВторой\nТретий";
    const list = formatSelection(text, { start: 0, end: 14 }, "list");
    expect(list.text).toBe("- Первый\n- Второй\nТретий");
    expect(formatSelection(list.text, list.selection, "list").text).toBe(text);
    expect(
      formatSelection("\nТекст", { start: 0, end: 0 }, "heading").text,
    ).toBe("## \nТекст");
  });
  it("inserts at a precise saved cursor or replaces a selected image without truncating adjacent text", () => {
    expect(
      replaceSelection("Первый Второй", { start: 7, end: 7 }, "Картинка ").text,
    ).toBe("Первый Картинка Второй");
    expect(
      replaceSelection("До картинка после", { start: 3, end: 11 }, "новая")
        .text,
    ).toBe("До новая после");
  });
});
describe("safe portable article image syntax", () => {
  it("round-trips layout, size, escaped alt text and a Russian caption through Markdown", () => {
    const data = {
      url: "https://example.test/a(1).png?x=1&y=2",
      alt: "Карта [учебная]",
      caption: "Подпись «пример»",
      layout: "left" as const,
      size: "small" as const,
    };
    const markdown = imageMarkdown(data);
    const parsed = articleImages("До\n\n" + markdown + "\n\nПосле");
    expect(parsed).toHaveLength(1);
    expect(parsed[0].data).toEqual(data);
    expect(parsed[0].start).toBe(4);
    expect(parsed[0].raw).toBe(markdown);
  });
  it("ignores examples inside code and supports ordinary Markdown images", () => {
    expect(
      articleImages(
        "`![тест](https://a.test/p.png)`\n```\n![тест](https://a.test/p.png)\n```",
      ),
    ).toHaveLength(0);
    expect(
      articleImages("![Описание](https://a.test/p.png)")[0].data.size,
    ).toBe("full");
  });
  it("rejects executable URLs and cannot turn arbitrary titles into CSS or HTML", () => {
    const base = {
      alt: "Описание",
      caption: "",
      layout: "left",
      size: "small",
    };
    for (const url of [
      "javascript:alert(1)",
      "data:image/svg+xml,test",
      "file:///secret",
      "https://user:password@example.test/p.png",
    ])
      expect(articleImageSchema.safeParse({ ...base, url }).success).toBe(
        false,
      );
    expect(imageOptions("fw-image:left;position:fixed:giant:<script>")).toEqual(
      { layout: "block", size: "full", caption: "" },
    );
    expect(() =>
      imageMarkdown({
        ...base,
        url: "https://example.test/p.png",
        layout: "absolute",
      } as never),
    ).toThrow();
  });
});
