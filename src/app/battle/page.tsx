import { BattleRoom } from "./BattleRoom";

export const metadata = { title: "Тактические сражения" };
export default async function BattlePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  return <BattleRoom room={typeof room === "string" ? room : null} />;
}
