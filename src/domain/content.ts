import { atlasPosition } from "./atlas";
import { z } from "zod";
export const spaces = ["Lore", "Rules", "Archive"] as const;
export const types = [
  "General article",
  "State",
  "Region",
  "Province",
  "Settlement",
  "Character",
  "Dynasty",
  "Historical event",
  "War",
  "Religion",
  "Organization",
  "Culture",
  "Item",
  "Game mechanic",
  "Document",
] as const;
export const canons = [
  "Canon",
  "In development",
  "Non-canon",
  "Deprecated",
] as const;
export const accesses = ["Public", "Restricted", "Administrator only"] as const;
export const knowledge = [
  "Common knowledge",
  "Specialized knowledge",
  "Limited knowledge",
  "Secret knowledge",
] as const;
export const sources = [
  "Objective fact",
  "In-world document",
  "Character testimony",
  "Belief or tradition",
  "Disputed information",
] as const;
const text = z.string().max(4000);
const ref = z
  .string()
  .regex(/^FW-[A-Z]+-\d+$/)
  .optional();
const refs = z
  .array(z.string().regex(/^FW-[A-Z]+-\d+$/))
  .max(100)
  .optional();
export const metadataSchemas = {
  "General article": z.object({ notes: text.optional() }),
  State: z.object({
    capital: ref,
    ruler: ref,
    government: text.optional(),
    religion: ref,
    dynasty: ref,
    territories: refs,
  }),
  Region: z.object({ parent: ref, territories: refs }),
  Province: z.object({ owner: ref, region: ref, settlements: refs }),
  Settlement: z.object({ province: ref, organization: refs }),
  Character: z.object({
    birth: text.optional(),
    death: text.optional(),
    dynasty: ref,
    titles: refs,
    relatives: refs,
    origin: ref,
  }),
  Dynasty: z.object({ founder: ref, members: refs }),
  "Historical event": z.object({
    start: text.optional(),
    end: text.optional(),
    location: ref,
    participants: refs,
    causes: text.optional(),
    consequences: text.optional(),
  }),
  War: z.object({
    start: text.optional(),
    end: text.optional(),
    participants: refs,
    causes: text.optional(),
    consequences: text.optional(),
  }),
  Religion: z.object({ beliefs: text.optional(), organizations: refs }),
  Organization: z.object({ location: ref, leader: ref, members: refs }),
  Culture: z.object({ regions: refs, traditions: text.optional() }),
  Item: z.object({ owner: ref, origin: ref, description: text.optional() }),
  "Game mechanic": z.object({
    conditions: text.optional(),
    cost: text.optional(),
    limitations: text.optional(),
    formulas: text.optional(),
    examples: text.optional(),
  }),
  Document: z.object({
    date: text.optional(),
    issuer: ref,
    participants: refs,
  }),
};
export function metadataSchemaFor(type: keyof typeof metadataSchemas) {
  return metadataSchemas[type]
    .extend({
      subtype: z.string().trim().min(1).max(100).optional(),
      bibliography: text.optional(),
      atlas: atlasPosition.optional(),
    })
    .strict();
}
export const relationTypes = [
  "rules",
  "belongs_to",
  "owns",
  "practices",
  "located_in",
  "participated_in",
  "dependent_on",
  "parent_of",
  "related_to",
] as const;
export function metadataFields(type: keyof typeof metadataSchemas) {
  return Object.entries(metadataSchemas[type].shape).map(([key, schema]) => ({
    key,
    kind: schema === refs ? "many" : schema === ref ? "one" : "text",
  }));
}
export const contentSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    slug: z
      .string()
      .min(1)
      .max(200)
      .regex(/^[\p{L}\p{N}-]+$/u),
    description: z.string().max(1000),
    markdown: z.string().max(200000),
    space: z.enum(spaces),
    categoryId: z.uuid().nullable(),
    type: z.enum(types),
    canonicity: z.enum(canons),
    access: z.enum(accesses),
    knowledge: z.enum(knowledge),
    source: z.enum(sources),
    aliases: z.array(z.string().trim().min(1).max(200)).max(50),
    tagIds: z.array(z.uuid()).max(50),
    metadata: z.record(z.string(), z.unknown()),
    cover: z
      .url()
      .refine((u) => /^https?:/.test(u))
      .optional(),
    demo: z.boolean().default(false),
    relations: z
      .array(
        z.object({
          target: z.string().regex(/^FW-[A-Z]+-\d+$/),
          type: z.enum(relationTypes),
          metadata: z.record(z.string(), z.unknown()).default({}),
          starts: z.string().max(100).optional(),
          ends: z.string().max(100).optional(),
        }),
      )
      .max(100)
      .default([]),
  })
  .superRefine((v, ctx) => {
    const parsed = metadataSchemaFor(v.type).safeParse(v.metadata);
    if (!parsed.success)
      ctx.addIssue({
        code: "custom",
        path: ["metadata"],
        message: parsed.error.message,
      });
  });
export type Content = z.infer<typeof contentSchema>;
export type Role = "Administrator" | "Editor";
export type Actor = { id: string; role: Role; name: string };
export type Article = {
  id: string;
  public_id: string;
  draft: Content;
  published: Content | null;
  status: "Draft" | "Published" | "Archived";
  access: Content["access"];
  version: number;
  revision: number;
  author_id: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};
export type PublicArticle = Omit<Article, "draft" | "published"> & {
  content: Content;
};
export function normalize(value: string) {
  return value.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
}
export function headingId(value: string) {
  return normalize(value)
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}
export function mapWikiLinks(
  markdown: string,
  replace: (raw: string) => string,
) {
  return markdown
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 ? part : part.replace(/\[\[([^\]\n]+)\]\]/g, replace),
    )
    .join("");
}
export function canRead(
  a: Pick<Article, "status" | "access">,
  actor?: Actor | null,
) {
  return (
    a.status === "Published" &&
    (a.access === "Public" ||
      actor?.role === "Administrator" ||
      (a.access === "Restricted" && actor?.role === "Editor"))
  );
}
export function wikiTokens(markdown: string) {
  // Fenced and inline code must remain literal.
  const clean = markdown.replace(
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g,
    "",
  );
  return [...clean.matchAll(/\[\[([^\]\n]+)\]\]/g)].map((m) => {
    const [destination, label] = m[1].split("|");
    const [target, section = ""] = destination.split("#");
    return {
      raw: m[0],
      target: target.trim(),
      section: headingId(section),
      label: label?.trim() || target.trim(),
    };
  });
}
