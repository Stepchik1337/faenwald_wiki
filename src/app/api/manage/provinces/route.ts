import { assertOrigin, requireAccount } from "@/server/auth";
import { apiError, boundedJson } from "@/server/http";
import { importProvinces, saveProvince } from "@/server/provinces";
import { z } from "zod";

export async function POST(request: Request) {
  try {
    await assertOrigin();
    const user = await requireAccount();
    const body = await boundedJson(request, 16384);
    if (z.strictObject({ action: z.literal("import") }).safeParse(body).success)
      return Response.json(await importProvinces(user.id));
    return Response.json(await saveProvince(user.id, body));
  } catch (e) {
    return apiError(e);
  }
}
