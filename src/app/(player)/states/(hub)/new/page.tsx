import Link from "next/link";
import { notFound } from "next/navigation";
import { StateDetailsForm } from "@/components/StateDetailsForm";
import { PageHeading, SectionPanel } from "@/components/ui/Workspace";
import { allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";

export default async function NewState() {
  if (!allows(await requirePageAccount(), "state.create")) notFound();
  return (
    <section className="game-office fw-create-state">
      <Link href="/profile#my-states">← Мои государства</Link>
      <PageHeading title="Создать государство">
        <p>
          Заполните сведения, чтобы создать черновик. Все поля, кроме описания,
          обязательны.
        </p>
      </PageHeading>
      <SectionPanel title="Сведения о государстве">
        <StateDetailsForm />
      </SectionPanel>
    </section>
  );
}
