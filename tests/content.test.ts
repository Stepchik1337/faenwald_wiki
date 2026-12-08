import { describe, it, expect } from "vitest";
import {
  canRead,
  normalize,
  wikiTokens,
  contentSchema,
  metadataSchemas,
  mapWikiLinks,
} from "../src/domain/content";
describe("content boundaries", () => {
  it("normalizes Russian and excludes wikilinks in code", () => {
    expect(normalize(" ЁЖ ")).toBe("еж");
    expect(
      wikiTokens("[[Статья#Обзор|текст]] `[[код]]`\n```\n[[код]]\n```"),
    ).toEqual([
      {
        raw: "[[Статья#Обзор|текст]]",
        target: "Статья",
        section: "обзор",
        label: "текст",
      },
    ]);
  });
  it("requires publication and independent access permissions", () => {
    expect(canRead({ status: "Draft", access: "Public" })).toBe(false);
    expect(canRead({ status: "Published", access: "Administrator only" })).toBe(
      false,
    );
    expect(
      canRead(
        { status: "Published", access: "Restricted" },
        { id: "1", name: "Editor", role: "Editor" },
      ),
    ).toBe(true);
  });
  it("rejects executable URLs and unvalidated metadata", () => {
    expect(
      contentSchema.shape.cover.safeParse("javascript:alert(1)").success,
    ).toBe(false);
    expect(
      contentSchema.shape.cover.safeParse("https://example.com/image.png")
        .success,
    ).toBe(true);
    expect(
      metadataSchemas.State.strict().safeParse({ ruler: "not-an-identifier" })
        .success,
    ).toBe(false);
    expect(mapWikiLinks("`[[A]]` and [[A]]", () => "<link>")).toBe(
      "`[[A]]` and <link>",
    );
  });
});
