import { allows } from "@/domain/accounts";
import { currentAccount } from "@/server/auth";
export async function GET() {
  const account = await currentAccount();
  return Response.json(
    account
      ? {
          id: account.id,
          name: account.name,
          manage: allows(account, "battle.rooms.manage"),
        }
      : {},
    {
      status: account ? 200 : 401,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
