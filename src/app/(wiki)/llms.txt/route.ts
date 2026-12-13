import { articleIndex } from "@/server/article-index";
import { articleUrl } from "@/server/articles";
export const dynamic = "force-dynamic";
export async function GET() {
  const all = await articleIndex();
  return new Response(
    `# FAENWALD WPG\n\nЭнциклопедия авторского мира Фенвальд. Демонстрационные материалы не являются утверждённым каноном. Учитывайте статусы каноничности и характер источника.\n\nПолная публичная база: /llms-full.txt\n\n${all.map((a) => `- [${a.content.title}](${articleUrl(a)}): ${a.public_id}; ${a.content.description}`).join("\n")}`,
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}
