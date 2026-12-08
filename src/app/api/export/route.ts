import { exportKnowledge } from "@/server/export";
import { actor } from "@/server/auth";
export const dynamic = "force-dynamic";
export async function HEAD(request: Request) {
  try {
    const p = Object.fromEntries(new URL(request.url).searchParams);
    const result = await exportKnowledge(
      { ...p, format: "md" },
      p.scope === "accessible" ? await actor() : null,
    );
    return new Response(null, {
      headers: {
        "X-Article-Count": String(result.count),
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response(null, { status: 400 });
  }
}
export async function GET(request: Request) {
  try {
    const parameters = Object.fromEntries(new URL(request.url).searchParams);
    const result = await exportKnowledge(
      parameters,
      parameters.scope === "accessible" ? await actor() : null,
    );
    return new Response(result.body as BodyInit, {
      headers: {
        "Content-Type": result.type,
        "Content-Disposition": `attachment; filename="faenwald-wiki.${result.extension}"`,
        "Cache-Control": "no-store",
        "X-Article-Count": String(result.count),
      },
    });
  } catch {
    return Response.json(
      { error: "Недопустимые параметры экспорта или превышен лимит." },
      { status: 400 },
    );
  }
}
