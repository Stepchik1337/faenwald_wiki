import Link from "next/link";
import { notFound } from "next/navigation";
import { metrics, metricCategories } from "@/domain/world-analytics";
import { requirePageAccount } from "@/server/auth";
import { readAnalyticsSettings } from "@/server/world-analytics";
import { VisibilityForm } from "@/components/analytics/VisibilityForm";
import "@/components/analytics/atlas.css";

export default async function AnalyticsSettings() {
  const actor = await requirePageAccount();
  const policies = await readAnalyticsSettings(actor.id);
  if (!policies) notFound();
  return (
    <section className="game-office atlas">
      <header className="atlas-masthead">
        <div>
          <p className="atlas-kicker">Управление миром</p>
          <h1>Доступность рейтингов</h1>
        </div>
        <Link href="/states/analytics">Открыть атлас</Link>
      </header>
      <p>
        Публикация открывает значения и историю действующих государств выбранной
        аудитории. Проверьте конфиденциальность показателя перед изменением.
        Если два поля позволяют вычислить третье закрытое, атлас скрывает одно
        из этих двух полей для соответствующей аудитории.
      </p>
      {Object.entries(metricCategories).map(([category, title]) => (
        <section className="atlas-ledger" key={category}>
          <h2>{title}</h2>
          <ul className="atlas-policies">
            {policies
              .filter((item) => metrics[item.metric_id].category === category)
              .map((item) => (
                <li key={item.metric_id}>
                  <div>
                    <strong>{metrics[item.metric_id].title}</strong>
                    <p>{metrics[item.metric_id].description}</p>
                  </div>
                  <VisibilityForm {...item} metric={item.metric_id} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
