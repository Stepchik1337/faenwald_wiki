import { search } from "@/server/search";
import { actor } from "@/server/auth";
export const dynamic = "force-dynamic";
export async function GET(r: Request) {
  try {
    return Response.json(
      await search(
        Object.fromEntries(new URL(r.url).searchParams),
        await actor(),
      ),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "Некорректный запрос" }, { status: 400 });
  }
}
