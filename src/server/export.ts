import { RequestError } from "@/server/http";
import { label } from "@/domain/i18n";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import { z } from "zod";
import { transaction } from "./db";
import { accessibleArticles, categories, tags, articleUrl } from "./articles";
import {
  spaces,
  wikiTokens,
  type PublicArticle,
  type Actor,
} from "@/domain/content";
export const exportSchema = z.object({
  scope: z.enum(["public", "accessible"]).default("public"),
  format: z.enum(["md", "txt", "json", "zip"]).default("md"),
  spaces: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(",") : []))
    .refine((a) =>
      a.every((s) => spaces.includes(s as (typeof spaces)[number])),
    ),
  category: z.uuid().optional(),
  article: z
    .string()
    .regex(/^FW-[A-Z]+-\d+$/)
    .optional(),
  depth: z.coerce.number().int().min(0).max(3).default(0),
  metadata: z.enum(["0", "1"]).default("1"),
  related: z.enum(["0", "1"]).default("1"),
});
export async function exportKnowledge(input: unknown, actor?: Actor | null) {
  const p = exportSchema.parse(input);
  if (p.scope === "accessible" && !actor)
    throw new RequestError(403, "Для закрытой выгрузки необходим вход");
  const snapshot = await transaction(
    async (tx) => ({
      all: await accessibleArticles(
        tx,
        p.scope === "accessible" ? actor : null,
      ),
      categories: await categories(tx),
      tags: await tags(tx),
    }),
    "read",
  );
  const selected = snapshot.all.filter(
    (a) =>
      (!p.spaces.length || p.spaces.includes(a.content.space)) &&
      (!p.category || a.content.categoryId === p.category) &&
      (!p.article || a.public_id === p.article),
  );
  const selectedIds = new Set(selected.map((a) => a.public_id));
  let frontier = selected;
  for (let level = 0; level < p.depth; level++) {
    const targets = new Set(
      frontier.flatMap((a) => [
        ...wikiTokens(a.content.markdown).map((t) => t.target),
        ...a.content.relations.map((r) => r.target),
      ]),
    );
    frontier = snapshot.all.filter(
      (a) => targets.has(a.public_id) && !selectedIds.has(a.public_id),
    );
    frontier.forEach((a) => selectedIds.add(a.public_id));
    selected.push(...frontier);
  }
  if (
    selected.length > 5000 ||
    selected.reduce(
      (sum, a) => sum + Buffer.byteLength(JSON.stringify(a.content), "utf8"),
      0,
    ) > 10_000_000
  )
    throw new RequestError(
      400,
      "Выгрузка слишком велика. Выберите пространство или категорию.",
    );
  const version = createHash("sha256")
    .update(
      JSON.stringify(selected.map((a) => [a.public_id, a.revision, a.content])),
    )
    .digest("hex")
    .slice(0, 20);
  const origin = process.env.PUBLIC_SITE_URL?.replace(/\/$/, "");
  const related = (a: PublicArticle) =>
    [
      ...new Set([
        ...wikiTokens(a.content.markdown).map((t) => t.target),
        ...a.content.relations.map((r) => r.target),
      ]),
    ].filter((id) => snapshot.all.some((a) => a.public_id === id));
  const articles = selected.map((a) => ({
    id: a.public_id,
    title: a.content.title,
    space: a.content.space,
    category:
      snapshot.categories.find((c) => c.id === a.content.categoryId)?.name ||
      null,
    tags: snapshot.tags
      .filter((t) => a.content.tagIds.includes(t.id))
      .map((t) => t.name),
    aliases: a.content.aliases,
    canonicity: a.content.canonicity,
    knowledge: a.content.knowledge,
    source: a.content.source,
    access: a.content.access,
    status: a.status,
    demo: a.content.demo,
    ...(p.metadata === "1" ? { metadata: a.content.metadata } : {}),
    ...(p.related === "1" ? { related: related(a) } : {}),
    url: origin ? origin + articleUrl(a) : articleUrl(a),
    markdown: a.content.markdown,
  }));
  const data = {
    project: "FAENWALD WIKI",
    generatedAt: new Date().toISOString(),
    version,
    language: "ru",
    spaces: [...new Set(selected.map((a) => a.content.space))],
    count: articles.length,
    articles,
  };
  const render = (a: (typeof articles)[number]) =>
    `<!-- ARTICLE START ${a.id} -->\n# ${a.title}\n\nID: ${a.id}\nURL: ${a.url}\nПространство: ${label(a.space)}\nКатегория: ${a.category || "—"}\nТеги: ${a.tags.join(", ")}\nАльтернативные названия: ${a.aliases.join(", ")}\nКаноничность: ${label(a.canonicity)}\nИзвестность: ${label(a.knowledge)}\nИсточник: ${label(a.source)}\n${a.demo ? "ДЕМОНСТРАЦИОННЫЙ МАТЕРИАЛ\n" : ""}${p.metadata === "1" ? `Метаданные: ${JSON.stringify(a.metadata)}\n` : ""}${p.related === "1" ? `Связанные статьи: ${a.related?.join(", ")}\n` : ""}\n${a.markdown}\n<!-- ARTICLE END ${a.id} -->`;
  const markdown = `# FAENWALD WIKI\n\nДата: ${data.generatedAt}\nВерсия: ${version}\nЯзык: ru\nПространства: ${data.spaces.map((s) => label(s)).join(", ")}\n\n## Оглавление\n\n${articles.map((a) => `- ${a.title} — ${a.id}`).join("\n")}\n\n${articles.map(render).join("\n\n---\n\n")}`;
  if (p.format === "zip") {
    const zip = new JSZip();
    zip.file("index.md", markdown.split("<!-- ARTICLE START")[0]);
    articles.forEach((a) => zip.file(`${a.id}.md`, render(a)));
    return {
      body: await zip.generateAsync({ type: "uint8array" }),
      type: "application/zip",
      extension: "zip",
      count: articles.length,
    };
  }
  return {
    body: p.format === "json" ? JSON.stringify(data, null, 2) : markdown,
    type:
      p.format === "json"
        ? "application/json; charset=utf-8"
        : p.format === "txt"
          ? "text/plain; charset=utf-8"
          : "text/markdown; charset=utf-8",
    extension: p.format,
    count: articles.length,
  };
}
