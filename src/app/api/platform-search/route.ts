import { platformSearch } from "@/server/platform-search";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? "",
    context = params.get("state") ?? "";
  if (q.length > 120 || context.length > 80)
    return new Response(null, { status: 400 });
  return Response.json(await platformSearch(q, context), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
