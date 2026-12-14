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
      mode={mode === "field" || mode === "training" ? mode : undefined}
      muster={room === "new" && mode === "muster"}
      room={typeof room === "string" ? room : null}
    />
  );
}
