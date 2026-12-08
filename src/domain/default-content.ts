import type { Content } from "./content";
export function emptyContent(
  space: Content["space"] = "Lore",
  categoryId: string | null = null,
): Content {
  return {
    title: "",
    slug: "",
    description: "",
    markdown: "",
    space,
    categoryId,
    type: "General article",
    canonicity: "In development",
    access: "Public",
    knowledge: "Common knowledge",
    source: "Objective fact",
    aliases: [],
    tagIds: [],
    metadata: {},
    demo: false,
    relations: [],
  };
}
export function titleSlug(title: string) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
}
