import { DataTable, PageHeading, StatusBadge } from "@/components/ui/Workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allows } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import { listRoles } from "@/server/game-admin";
import {
  DeleteRole,
  RoleDetailsForm,
  RolePolicyEditor,
} from "@/components/RbacForms";

export default async function Roles() {
  const actor = await requirePageAccount();
  if (!allows(actor, "roles.read") && !allows(actor, "permissions.read"))
    notFound();
  const ordinary = actor.roles.includes("SUPERADMIN");
  const canEditPolicy = ordinary && allows(actor, "roles.manage");
  const roles = await listRoles(actor, canEditPolicy);

  return (
    <section className="game-office">
      <Link href="/manage">← Управление</Link>
      <PageHeading title="Роли и разрешения" />
      {ordinary && allows(actor, "roles.create") && (
        <details className="game-panel">
          <summary>Создать роль</summary>
          <RoleDetailsForm />
        </details>
      )}
      <DataTable label="Реестр ролей">
        <thead>
          <tr>
            <th>Роль</th>
            <th>Настройки</th>
          </tr>
        </thead>
        <tbody>
          {roles.map((role) => (
            <tr key={role.id} className="game-role-card">
              <td>
                <h2>{role.label}</h2>
                <p>
                  <StatusBadge tone={role.system ? "neutral" : "positive"}>
                    {role.system ? "Системная роль" : "Пользовательская роль"}
                  </StatusBadge>{" "}
                  · Пользователей: {role.members}
                </p>
                {role.description && (
                  <p className="game-description">{role.description}</p>
                )}
              </td>
              <td className="fw-role-options">
                {ordinary && !role.system && allows(actor, "roles.edit") && (
                  <details className="game-panel">
                    <summary>Редактировать роль</summary>
                    <RoleDetailsForm
                      key={JSON.stringify([role.label, role.description])}
                      role={role}
                    />
                    {role.members === 0 && allows(actor, "roles.delete") && (
                      <DeleteRole id={role.id} />
                    )}
                  </details>
                )}
                <details className="game-panel">
                  <summary>Разрешения ({role.permissions.length})</summary>
                  <RolePolicyEditor
                    key={role.revision ?? role.permissions.join(",")}
                    id={role.id}
                    assigned={role.permissions}
                    members={role.members}
                    revision={role.id === "SUPERADMIN" ? null : role.revision}
                  />
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </section>
  );
}
