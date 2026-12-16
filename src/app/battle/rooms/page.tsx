import { notFound } from "next/navigation";
import { currentAccount } from "@/server/auth";
import { allows } from "@/domain/accounts";
import { Registry } from "./Registry";
export default async function Rooms() {
  if (!allows(await currentAccount(), "battle.rooms.manage")) notFound();
  return <Registry />;
}
