import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { readReformGuide } from "@/server/reforms";
import { MetricMatrix } from "@/components/reforms/Settings";
import "@/components/reforms/reforms.css";

export default async function Page() {
  const actor = await requirePageAccount();
  const data = await readReformGuide(actor.id, true);
  if (!data) notFound();
  return (
    <section className="game-office reform-office">
      <h1>Реформы и эффекты</h1>
      <p>Игровые механики · Справочник показателей</p>
      <nav className="game-actions">
        <Link href="/manage/reforms/criteria">Критерии оценки реформ</Link>
        <Link href="/states/reforms">Справочник для игроков</Link>
      </nav>
      <MetricMatrix metrics={data.metrics} editable />
    </section>
  );
}
