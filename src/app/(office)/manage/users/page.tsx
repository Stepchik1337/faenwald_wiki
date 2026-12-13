import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import {
  DataTable,
  FilterBar,
  PageHeading,
  SearchField,
  StatusBadge,
  EmptyState,
} from "@/components/ui/Workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import { listAccounts, userRoleOptions } from "@/server/game-admin";
import { ListPages, pageNumber } from "@/components/GameStateList";

export default async function Users({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    role?: string;
    status?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const actor = await requirePageAccount();
  if (!allows(actor, "users.read") && !allows(actor, "users.manage"))
    notFound();
  const raw = await searchParams;
  const q =
    typeof raw.q === "string" ? raw.q.trim().toLowerCase().slice(0, 254) : "";
  const role = typeof raw.role === "string" ? raw.role.slice(0, 40) : "";
  const status =
    raw.status === "active" || raw.status === "suspended" ? raw.status : "";
  const sort = raw.sort === "newest" ? "newest" : "handle";
  const page = pageNumber(raw.page);
  const [users, roles] = await Promise.all([
    listAccounts(actor, q, (page - 1) * 40, { role, status, sort }),
    userRoleOptions(actor),
  ]);
  const back =
    "/manage/users?" +
    new URLSearchParams({ q, role, status, sort, page: String(page) });
  return (
    <section className="game-office">
      <Link href="/manage">← Управление</Link>
      <PageHeading title="Пользователи" />
      <FilterBar
        action="/manage/users"
        reset="/manage/users"
        account={actor.id}
        key={JSON.stringify([q, role, status, sort])}
        filters={{ q, role, status, sort: sort === "handle" ? "" : sort }}
        count={{ shown: Math.min(40, users.length), more: users.length > 40 }}
      >
        <SearchField label="Логин" name="q" defaultValue={q} maxLength={254} />
        <label>
          Роль
          <select name="role" defaultValue={role}>
            <option value="">Все роли</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Статус
          <select name="status" defaultValue={status}>
            <option value="">Все статусы</option>
            <option value="active">Активный</option>
            <option value="suspended">Приостановлен</option>
          </select>
        </label>
        <label>
          Сортировка
          <select name="sort" defaultValue={sort}>
            <option value="handle">По логину</option>
            <option value="newest">Сначала новые</option>
          </select>
        </label>
        <button>
          <ActionIcon name="search" />
          Найти
        </button>
      </FilterBar>
      {!users.length ? (
        <EmptyState>Пользователи не найдены.</EmptyState>
      ) : (
        <DataTable label="Пользователи">
          <thead>
            <tr>
              <th>Логин и ID</th>
              <th>Роли</th>
              <th>Регистрация</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {users.slice(0, 40).map((user) => (
              <tr key={user.id}>
                <td>
                  <Link
                    href={
                      "/manage/users/" +
                      user.id +
                      "?" +
                      new URLSearchParams({ registryFrom: back })
                    }
                  >
                    {user.handle}
                  </Link>
                  <small>{user.id}</small>
                </td>
                <td>
                  {user.roles.map((r) => user.role_labels[r]).join(", ") || "—"}
                </td>
                <td>
                  {new Date(user.created_at).toLocaleDateString("ru-RU", {
                    timeZone: "UTC",
                  })}
                </td>
                <td>
                  <StatusBadge tone={user.suspended ? "neutral" : "positive"}>
                    {user.suspended ? "Приостановлен" : "Активный"}
                  </StatusBadge>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      <ListPages
        page={page}
        hasNext={users.length > 40}
        href={(n) =>
          "/manage/users?" +
          new URLSearchParams({ q, role, status, sort, page: String(n) })
        }
      />
    </section>
  );
}
