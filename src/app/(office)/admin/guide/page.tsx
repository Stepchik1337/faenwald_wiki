import { requirePageActor } from "@/server/auth";
import { categories } from "@/server/articles";
import { AdminGuide } from "@/components/AdminGuide";
export const metadata = { title: "Руководство администратора" };
export default async function GuidePage() {
  const actor = await requirePageActor();
  const cats = await categories();
  const first = cats.find((c) => c.space === "Lore" && !c.parent_id) || cats[0];
  return (
    <>
      <div className="guide-heading">
        <p className="eyebrow">FAENWALD WIKI · ПОМОЩЬ</p>
        <h1>Ваша вики. Всё под рукой.</h1>
        <p>
          От первой статьи до управления знаниями — короткие шаги, живые примеры
          и переходы прямо к нужным действиям.
        </p>
      </div>
      <AdminGuide
        firstCategory={first ? { id: first.id, name: first.name } : undefined}
        isAdministrator={actor.role === "Administrator"}
      />
    </>
  );
}
