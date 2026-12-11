"use client";

import { roleNames, type GameRole, type Permission } from "@/domain/accounts";
import { GameForm } from "./GameForms";

export function RoleForm({
  userId,
  choices,
  assigned,
}: {
  userId: string;
  choices: GameRole[];
  assigned: GameRole[];
}) {
  if (!choices.length) return null;
  return (
    <GameForm
      url="/api/game-admin"
      method="PATCH"
      label="Применить роль"
      data={(f) => ({
        kind: "role",
        userId,
        role: f.role,
        grant: f.operation === "grant",
      })}
    >
      <div className="game-fields">
        <label>
          Роль
          <select name="role">
            {choices.map((role) => (
              <option key={role} value={role}>
                {roleNames[role]}
                {assigned.includes(role) ? " · назначена" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Действие
          <select name="operation">
            <option value="grant">Назначить</option>
            <option value="revoke">Отозвать</option>
          </select>
        </label>
      </div>
    </GameForm>
  );
}

export function PermissionForm({
  role,
  permissions,
  assigned,
}: {
  role: GameRole;
  permissions: Permission[];
  assigned: Permission[];
}) {
  return (
    <GameForm
      url="/api/game-admin"
      method="PATCH"
      label="Применить разрешение"
      data={(f) => ({
        kind: "permission",
        role,
        permission: f.permission,
        grant: f.operation === "grant",
      })}
    >
      <div className="game-fields">
        <label>
          Разрешение
          <select name="permission">
            {permissions.map((permission) => (
              <option key={permission} value={permission}>
                {permission}
                {assigned.includes(permission) ? " · включено" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Действие
          <select name="operation">
            <option value="grant">Выдать</option>
            <option value="revoke">Отозвать</option>
          </select>
        </label>
      </div>
    </GameForm>
  );
}

export function StatusForm({
  id,
  status,
}: {
  id: string;
  status: "ACTIVE" | "ARCHIVED";
}) {
  return (
    <GameForm
      url={"/api/states/" + id}
      method="PATCH"
      label={status === "ACTIVE" ? "Активировать" : "Архивировать"}
      confirmMessage={
        status === "ARCHIVED" ? "Архивировать государство?" : undefined
      }
      data={() => ({ action: "status", status })}
    />
  );
}

export function MembershipForm({
  id,
  actions,
  members,
}: {
  id: string;
  actions: ("grant" | "revoke" | "transfer")[];
  members: { id: string; handle: string; access: "OWNER" | "MANAGER" }[];
}) {
  const labels = {
    grant: "Назначить управляющего",
    revoke: "Отозвать доступ управляющего",
    transfer: "Передать владение",
  };
  return (
    <>
      <ul className="game-links">
        {members.map((user) => (
          <li key={user.id}>
            {user.handle} ·{" "}
            {user.access === "OWNER" ? "Владелец" : "Управляющий"}
          </li>
        ))}
      </ul>
      <GameForm
        url={"/api/states/" + id}
        method="PATCH"
        label="Изменить доступ"
        confirmMessage="Применить выбранное изменение доступа?"
        data={(f) => ({ action: f.operation, handle: f.handle })}
      >
        <div className="game-fields">
          <label>
            Логин игрока
            <input name="handle" maxLength={254} required />
          </label>
          <label>
            Действие
            <select name="operation">
              {actions.map((action) => (
                <option key={action} value={action}>
                  {labels[action]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {actions.includes("transfer") && (
          <small>
            При передаче прежний владелец теряет доступ к управлению.
          </small>
        )}
      </GameForm>
    </>
  );
}
