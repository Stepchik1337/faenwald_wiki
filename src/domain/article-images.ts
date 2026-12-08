import { z } from "zod";
export const imageLayouts = ["block", "left", "right", "center"] as const;
export const imageSizes = ["small", "medium", "large", "full"] as const;
export const articleImageSchema = z.object({
  url: z
    .string()
    .max(4000)
    .refine((value) => {
      try {
        const u = new URL(value);
        return (
          ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
        );
      } catch {
        return false;
      }
    }, "Нужна прямая ссылка http:// или https:// на изображение"),
  alt: z.string().trim().min(1, "Добавьте описание изображения").max(500),
  caption: z.string().max(500),
  layout: z.enum(imageLayouts),
  size: z.enum(imageSizes),
});
export type ArticleImageData = z.infer<typeof articleImageSchema>;
export function imageOptions(
  title?: string | null,
): Pick<ArticleImageData, "layout" | "size" | "caption"> {
  const match = title?.match(
    /^fw-image:(block|left|right|center):(small|medium|large|full)(?::(.*))?$/,
  );
  if (!match) return { layout: "block", size: "full", caption: "" };
  let caption = "";
  try {
    caption = decodeURIComponent(match[3] || "").slice(0, 500);
  } catch {}
  return {
    layout: match[1] as ArticleImageData["layout"],
    size: match[2] as ArticleImageData["size"],
    caption,
  };
}
export function imageMarkdown(data: ArticleImageData) {
  const image = articleImageSchema.parse(data);
  const url = new URL(image.url).href.replace(/[<>"\s]/g, (c) =>
    encodeURIComponent(c),
  );
  const alt = image.alt.replace(/\\/g, "\\\\").replace(/([\[\]])/g, "\\$1");
  return `![${alt}](<${url}> "fw-image:${image.layout}:${image.size}:${encodeURIComponent(image.caption)}")`;
}
export type ImageToken = {
  start: number;
  end: number;
  raw: string;
  data: ArticleImageData;
};
export function articleImages(markdown: string): ImageToken[] {
  const code = [
    ...markdown.matchAll(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g),
  ].map((m) => ({ start: m.index!, end: m.index! + m[0].length }));
  return [
    ...markdown.matchAll(
      /!\[((?:\\.|[^\]\\])*)\]\(\s*(?:<([^>\n]+)>|([^\s)\n]+))\s*(?:"([^"\n]*)")?\s*\)/g,
    ),
  ]
    .filter((m) => !code.some((c) => m.index! >= c.start && m.index! < c.end))
    .map((m) => ({
      start: m.index!,
      end: m.index! + m[0].length,
      raw: m[0],
      data: {
        url: m[2] || m[3],
        alt: m[1].replace(/\\([\\\[\]])/g, "$1"),
        ...imageOptions(m[4]),
      },
    }));
}
