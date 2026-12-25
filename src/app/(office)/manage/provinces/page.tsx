import { notFound } from "next/navigation";
import Link from "next/link";
import {
  DataTable,
  PageHeading,
  SearchField,
  EmptyState,
} from "@/components/ui/Workspace";
import { allows } from "@/domain/accounts";
import { provinceKinds } from "@/domain/provinces";
import { requirePageAccount } from "@/server/auth";
import { registry } from "@/server/provinces";
import { Editor, Import } from "./Editor";
import css from "./registry.module.css";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; id?: string; page?: string }>;
}) {
  const user = await requirePageAccount();
  if (!allows(user, "map.province.edit")) notFound();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  const matches = await registry(user.id, q);
  const last = Math.max(1, Math.ceil(matches.length / 30));
  const page = Math.min(
    last,
    Math.max(1, Math.floor(Number(params.page) || 1)),
  );
  const selected = matches.find((r) => r.id === Number(params.id));
  const href = (page: number, id?: number) => ({
    pathname: "/manage/provinces",
    query: { q, page, id },
  });
  return (
    <section className="game-office office-page">
      <PageHeading title="Провинции" actions={<Import />}>
        Карта v2 · предварительная геометрия
      </PageHeading>
      <form className={css.search} action="/manage/provinces">
        <SearchField
          label="ID, название или вариант названия"
          name="q"
          maxLength={120}
          defaultValue={q}
          key={q}
        />
        <button>Найти</button>
        <Link href="/manage/provinces">Сбросить</Link>
      </form>
      {selected && (
        <Editor
          key={selected.id + "-" + selected.version}
          row={selected}
          back={href(page)}
        />
      )}
      {matches.length ? (
        <>
          <DataTable label="Реестр провинций">
            <thead>
              <tr>
                <th>ID</th>
                <th>Название</th>
                <th>Тип</th>
                <th>Статус</th>
                <th>Версия</th>
              </tr>
            </thead>
            <tbody>
              {matches.slice((page - 1) * 30, page * 30).map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>
                    <Link href={href(page, r.id)}>{r.name}</Link>
                  </td>
                  <td>{provinceKinds[r.kind]}</td>
                  <td>{r.archived ? "В архиве" : "Активна"}</td>
                  <td>{r.version}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <nav className={css.search} aria-label="Страницы провинций">
            {page > 1 && <Link href={href(page - 1)}>Назад</Link>} {page} /{" "}
            {last} · Всего {matches.length}{" "}
            {page < last && <Link href={href(page + 1)}>Далее</Link>}
          </nav>
        </>
      ) : (
        <EmptyState>
          {q ? "Совпадений нет" : "Для начала импортируйте карту v2."}
        </EmptyState>
      )}
    </section>
  );
}
