import { currentAccount } from "@/server/auth";
import { readWorldAnalytics, analyticsQuery } from "@/server/world-analytics";
import { apiError } from "@/server/http";

export async function GET(request: Request) {
  try {
    const input = new URL(request.url).searchParams;
    const raw = Object.fromEntries(input);
    const query = analyticsQuery.parse({
      ...raw,
      compare: input.getAll("compare"),
    });
    const account = await currentAccount();
    return Response.json(await readWorldAnalytics(account?.id ?? null, query), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
