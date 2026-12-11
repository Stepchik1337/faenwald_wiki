import { LegacyOffice } from "@/components/administration/LegacyOffice";
import type { OfficeQuery } from "@/domain/administration";
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<OfficeQuery>;
}) {
  return (
    <section className="game-office">
      <h1>Журнал действий</h1>
      <LegacyOffice query={await searchParams} auditOnly />
    </section>
  );
}
