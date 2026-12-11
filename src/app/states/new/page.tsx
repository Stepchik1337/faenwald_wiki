import { notFound } from "next/navigation";
import { StateDetailsForm } from "@/components/StateDetailsForm";
import { allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";

export default async function NewState() {
  if (!allows(await requirePageAccount(), "state.create")) notFound();
  return (
    <section className="game-office">
      <h1>Создать государство</h1>
      <p>Новое государство появится в списке ваших черновиков.</p>
      <StateDetailsForm />
    </section>
  );
}
