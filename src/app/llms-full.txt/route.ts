import { exportKnowledge } from "@/server/export";
export const dynamic = "force-dynamic";
export async function GET() {
  const result = await exportKnowledge({ format: "txt" });
  return new Response(result.body as BodyInit, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
