import { platformSearch } from "@/server/platform-search";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? "",
    context = params.get("state") ?? "";
  if (q.length > 120 || context.length > 80)
    return new Response(null, { status: 400 });
  const owner = request.headers.get("X-Context-Account");
  const data = await platformSearch(q, context, owner);
  return Response.json(data, {
    status: data ? 200 : 409,
    headers: { "Cache-Control": "private, no-store" },
  });
}
