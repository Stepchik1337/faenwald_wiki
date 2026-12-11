import Link from "next/link";
import { notFound } from "next/navigation";
import {
  allows,
  permissionCatalog,
  permissions,
  protectedPermission,
} from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import { listRoles } from "@/server/game-admin";
import {
  DeleteRole,
  PermissionAssignment,
  RoleDetailsForm,
} from "@/components/RbacForms";

export default async function Roles({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const actor = await requirePageAccount();
  if (!allows(actor, "roles.read") && !allows(actor, "permissions.read"))
    notFound();
  const roles = await listRoles(actor);
  const raw = (await searchParams).q;
  const q =
    typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 100) : "";
  const catalog = permissions.filter((p) =>
    [p, permissionCatalog[p].name, permissionCatalog[p].group].some((v) =>
      v.toLowerCase().includes(q),
    ),
  );
  const ordinary = actor.roles.includes("SUPERADMIN");
  return (
    <section className="game-office">
      <Link href="/manage">← Управление</Link>
      <h1>Роли и разрешения</h1>
      {ordinary && allows(actor, "roles.create") && (
        <details className="game-panel">
          <summary>Создать пользовательскую роль</summary>
          <RoleDetailsForm />
        </details>
      )}
      <ul className="game-role-list">
        {roles.map((role) => (
          <li key={role.id}>
            <details className="game-panel">
              <summary>
                {role.label} · пользователей {role.members}
              </summary>
              <p>
                {role.description ||
                  (role.system ? "Системная роль" : "Описание отсутствует")}
              </p>
              <p>
                {role.permissions
                  .map((p) => permissionCatalog[p].name)
                  .join(" · ") || "Разрешения не выданы."}
              </p>
              {ordinary && !role.system && allows(actor, "roles.edit") && (
                <RoleDetailsForm role={role} />
              )}
              {ordinary &&
                !role.system &&
                role.members === 0 &&
                allows(actor, "roles.delete") && <DeleteRole id={role.id} />}
              {ordinary &&
                role.id !== "SUPERADMIN" &&
                allows(actor, "roles.manage") && (
                  <PermissionAssignment
                    target={{ role: role.id }}
                    choices={permissions.filter((p) => !protectedPermission(p))}
                    assigned={role.permissions}
                    affected={role.members}
                  />
                )}
            </details>
          </li>
        ))}
      </ul>
      <section className="game-panel">
        <h2>Каталог разрешений</h2>
        <form className="game-actions">
          <label>
            Поиск по каталогу
            <input name="q" defaultValue={q} />
          </label>
          <button>Найти</button>
        </form>
        {!catalog.length && <p>Совпадений нет.</p>}
        {Object.entries(
          Object.groupBy(catalog, (p) => permissionCatalog[p].group),
        ).map(([group, keys]) => (
          <details key={group}>
            <summary>{group}</summary>
            <dl>
              {keys!.map((key) => (
                <div key={key}>
                  <dt>
                    {permissionCatalog[key].name}
                    {protectedPermission(key) ? " · системное" : ""}
                  </dt>
                  <dd>
                    {permissionCatalog[key].description} <code>{key}</code>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </section>
    </section>
  );
}
