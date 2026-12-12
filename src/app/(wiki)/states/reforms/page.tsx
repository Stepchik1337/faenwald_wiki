import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { readReformGuide } from "@/server/reforms";
import { MetricMatrix } from "@/components/reforms/Settings";
import { CriteriaList } from "@/components/reforms/Evaluation";
import "@/components/reforms/reforms.css";

export default async function Page() {
  const actor = await requirePageAccount();
  const data = await readReformGuide(actor.id);
  if (!data) notFound();
  return (
    <section className="game-office reform-office">
      <Link href="/states">← Государства</Link>
      <h1>Справочник реформ</h1>
      <p>
        Эффект равен доле от максимума по оценке вердера с учётом установленного
        минимума. Отклонённые реформы эффекта не дают.
      </p>
      <h2>Диапазоны эффектов</h2>
      <MetricMatrix metrics={data.metrics} />
      <h2>Критерии оценки</h2>
      {data.criteria ? (
        <>
          <p>Действует версия {data.criteria.version}</p>
          <CriteriaList criteria={data.criteria.criteria} />
        </>
      ) : (
        <p>Критерии пока не опубликованы.</p>
      )}
    </section>
  );
}
