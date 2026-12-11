import { z } from "zod";
import { assertOrigin, requireAccount } from "@/server/auth";
import { readState, saveEconomy } from "@/server/game-states";
import { apiError, boundedJson } from "@/server/http";

type Context = { params: Promise<{ id: string }> };
const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: Context) {
  try {
    const account = await requireAccount();
    const data = await readState(z.uuid().parse((await params).id), account);
    if (!data?.economy)
      return Response.json(
        { error: "Экономика недоступна." },
        { status: 404, headers: privateHeaders },
      );
    const { domain, vassals, treasury, version } = data.economy;
    return Response.json(
      {
        input: { domain, vassals, treasury },
        version,
        editable: data.editEconomy,
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    await assertOrigin();
    const account = await requireAccount();
    const id = z.uuid().parse((await params).id);
    const { input, version } = z
      .strictObject({
        input: z.unknown(),
        version: z.number().int().positive(),
      })
      .parse(await boundedJson(request, 200000));
    return Response.json(await saveEconomy(account.id, id, version, input), {
      headers: privateHeaders,
    });
  } catch (error) {
    return apiError(error);
  }
}
