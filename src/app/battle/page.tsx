import { allows } from "@/domain/accounts";
import { currentAccount } from "@/server/auth";
import { BattleRoom } from "./BattleRoom";

export const metadata = { title: "Тактические сражения" };
export default async function BattlePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string; mode?: string }>;
}) {
  const { room, mode } = await searchParams;
  return (
    <BattleRoom
      manage={!!room && allows(await currentAccount(), "battle.rooms.manage")}
      muster={room === "new" && mode === "muster"}
      room={typeof room === "string" ? room : null}
    />
  );
}
