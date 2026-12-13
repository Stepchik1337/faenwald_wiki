import { assertOrigin, requireAccount } from "@/server/auth";
import { apiError, boundedJson } from "@/server/http";
import { saveFeatured } from "@/server/featured";
export async function POST(request: Request) {
  try {
    await assertOrigin();
    const user = await requireAccount();
    return Response.json(
      await saveFeatured(user.id, await boundedJson(request)),
    );
  } catch (error) {
    return apiError(error);
  }
}
