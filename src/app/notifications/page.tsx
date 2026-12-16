import { redirect } from "next/navigation";
import { currentAccount } from "@/server/auth";
import { NotificationCenter } from "@/components/NotificationCenter";
export default async function Notifications() {
  if (!(await currentAccount())) redirect("/login");
  return (
    <main
      id="content"
      style={{ maxWidth: 880, margin: "auto", padding: "2vw" }}
    >
      <h1>Уведомления</h1>
      <NotificationCenter />
    </main>
  );
}
