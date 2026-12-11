"use client";

import { useState } from "react";
import { permissionCatalog, type Permission } from "@/domain/accounts";
import { GameForm } from "./GameForms";

const url = "/api/game-admin";
export function RoleAssignment({
  userId,
  choices,
  grant,
}: {
  userId: string;
  choices: { id: string; label: string }[];
  grant: boolean;
}) {
  if (!choices.length) return null;
  return (
    <GameForm
      url={url}
      method="PATCH"
      label={grant ? "Назначить роль" : "Отозвать роль"}
      confirmMessage={!grant ? "Отозвать выбранную роль?" : undefined}
      data={(f) => ({ kind: "role", userId, role: f.role, grant })}
    >
      <label>
        {grant ? "Доступные роли" : "Назначенные роли"}
        <select name="role">
          {choices.map((role) => (
            <option key={role.id} value={role.id}>
              {role.label}
            </option>
          ))}
        </select>
      </label>
    </GameForm>
  );
}
export function PermissionAssignment({
  target,
  choices,
  assigned,
  affected,
}: {
  target: { role: string } | { userId: string };
  choices: Permission[];
  assigned: Permission[];
  affected?: number;
}) {
  const [query, setQuery] = useState("");
  const filtered = choices.filter((key) =>
    [key, permissionCatalog[key].name, permissionCatalog[key].group].some(
      (text) => text.toLowerCase().includes(query.toLowerCase()),
    ),
  );
  const groups = Object.groupBy(
    filtered,
    (key) => permissionCatalog[key].group,
  );
  return (
    <GameForm
      url={url}
      method="PATCH"
      label="Применить разрешение"
      confirmMessage={
        affected === undefined
          ? "Изменить индивидуальное разрешение?"
          : `Изменение затронет пользователей: ${affected}. Продолжить?`
      }
      data={(f) =>
        "role" in target
          ? {
              kind: "permission",
              ...target,
              permission: f.permission,
              grant: f.operation === "grant",
              expectedMembers: affected,
            }
          : {
              kind: "direct",
              ...target,
              permission: f.permission,
              grant: f.operation === "grant",
            }
      }
    >
      <label>
        Поиск разрешений
        <input
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
      </label>
      <label>
        Разрешение
        <select
          name="permission"
          required
          key={query}
          defaultValue={filtered[0] ?? ""}
        >
          {!filtered.length && <option value="">Разрешения не найдены</option>}
          {Object.entries(groups).map(([group, keys]) => (
            <optgroup key={group} label={group}>
              {keys!.map((key) => (
                <option key={key} value={key}>
                  {permissionCatalog[key].name}
                  {assigned.includes(key) ? " · включено" : ""}
                </option>
              ))}
            </optgroup>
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
      {affected !== undefined && <p>Пользователей с ролью: {affected}</p>}
    </GameForm>
  );
}
export function AccountStatusForm({
  userId,
  suspended,
}: {
  userId: string;
  suspended: boolean;
}) {
  return (
    <GameForm
      url={url}
      method="PATCH"
      label={suspended ? "Восстановить доступ" : "Приостановить доступ"}
      confirmMessage="Изменить статус аккаунта? Текущие сессии будут отозваны."
      data={() => ({ kind: "suspend", userId, suspended: !suspended })}
    />
  );
}
export function RoleDetailsForm({
  role,
}: {
  role?: { id: string; label: string; description: string };
}) {
  return (
    <GameForm
      url={url}
      method="PATCH"
      label={role ? "Сохранить роль" : "Создать роль"}
      data={(details) =>
        role
          ? { kind: "role-edit", role: role.id, details }
          : { kind: "role-create", details }
      }
    >
      <label>
        Название
        <input
          name="label"
          required
          minLength={2}
          maxLength={64}
          defaultValue={role?.label}
        />
      </label>
      <label>
        Описание
        <textarea
          name="description"
          maxLength={400}
          defaultValue={role?.description}
        />
      </label>
    </GameForm>
  );
}
export function DeleteRole({ id }: { id: string }) {
  return (
    <GameForm
      url={url}
      method="PATCH"
      label="Удалить роль"
      confirmMessage="Удалить неиспользуемую роль?"
      data={() => ({ kind: "role-delete", role: id })}
    />
  );
}
