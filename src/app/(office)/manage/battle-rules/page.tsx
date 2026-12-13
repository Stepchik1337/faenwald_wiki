import { requirePageAccount } from "@/server/auth";
import { notFound } from "next/navigation";
import { ruleDesk } from "@/server/battle-rules";
import { Desk } from "./Desk";
import "./desk.css";
export default async function Page() {
  const actor = await requirePageAccount();
  if (!actor.roles.includes("SUPERADMIN") || actor.suspended) notFound();
  const data = await ruleDesk(actor.id);
  return <Desk data={data} key={data.revision} />;
}
