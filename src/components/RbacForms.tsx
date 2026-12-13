"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  permissionCatalog,
  permissions,
  protectedPermission,
  type Permission,
} from "@/domain/accounts";
import { GameForm, gameRequest } from "./GameForms";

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
      icon="shield"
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
  userId,
  choices,
  assigned,
}: {
  userId: string;
  choices: Permission[];
  assigned: Permission[];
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
      icon="check"
      label="Применить разрешение"
      confirmMessage="Изменить индивидуальное разрешение?"
      data={(fields) => ({
        kind: "direct",
        userId,
        permission: fields.permission,
        grant: fields.operation === "grant",
      })}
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
      icon="shield"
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
      icon={role ? "save" : "plus"}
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
      icon="trash"
      label="Удалить роль"
      confirmMessage="Удалить неиспользуемую роль?"
      data={() => ({ kind: "role-delete", role: id })}
    />
  );
}

export function RolePolicyEditor({
  id,
  assigned,
  members,
  revision,
}: {
  id: string;
  assigned: Permission[];
  members: number;
  revision: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(assigned);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const added = draft.filter((permission) => !assigned.includes(permission));
  const removed = assigned.filter((permission) => !draft.includes(permission));
  const dirty = Boolean(added.length || removed.length);
  const filtered = permissions.filter((permission) => {
    const { name, description, group } = permissionCatalog[permission];
    const search = query.trim().toLowerCase();
    return [permission, name, description, group].some((text) =>
      text.toLowerCase().includes(search),
    );
  });
  const groups = Object.groupBy(
    filtered,
    (permission) => permissionCatalog[permission].group,
  );

  async function save() {
    if (!revision || busy || !dirty) return;
    setBusy(true);
    setMessage("");
    try {
      await gameRequest(url, "PATCH", {
        kind: "role-policy",
        role: id,
        revision,
        permissions: draft,
      });
      setFailed(false);
      setMessage("Разрешения сохранены.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "Не удалось сохранить разрешения.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="game-form game-role-policy">
      <label>
        Поиск разрешений
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {id === "SUPERADMIN" && <p>Полномочия ординария защищены.</p>}
      {!filtered.length && <p>Разрешения не найдены.</p>}
      {Object.entries(groups).map(([group, keys]) => (
        <fieldset key={group} className="game-permission-group">
          <legend>{group}</legend>
          {keys!.map((permission) => {
            const enabled = draft.includes(permission);
            const locked = protectedPermission(permission);
            const { name, description } = permissionCatalog[permission];
            return (
              <label className="game-permission-row" key={permission}>
                <span>
                  <strong>{name}</strong>
                  <small>{description}</small>
                  {locked && <small>Зарезервировано для ординария</small>}
                </span>
                <span
                  className="game-permission-control"
                  data-enabled={enabled}
                >
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={name}
                    checked={enabled}
                    disabled={!revision || locked || busy}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setDraft((current) =>
                        checked
                          ? [...current, permission]
                          : current.filter((key) => key !== permission),
                      );
                      setMessage("");
                    }}
                  />
                  <span>{enabled ? "Включено" : "Выключено"}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ))}
      {dirty && (
        <section
          className="game-panel game-permission-review"
          aria-label="Изменения разрешений"
        >
          <p>Пользователей с этой ролью: {members}</p>
          {[
            { label: "Будут добавлены", keys: added },
            { label: "Будут отозваны", keys: removed },
          ].map(
            ({ label, keys }) =>
              keys.length > 0 && (
                <div key={label}>
                  <strong>{label}</strong>
                  <ul>
                    {keys.map((key) => (
                      <li key={key}>{permissionCatalog[key].name}</li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </section>
      )}
      {revision && (
        <div className="game-actions">
          <button
            type="button"
            className="button"
            disabled={!dirty || busy}
            onClick={save}
          >
            <ActionIcon name="save" />
            Сохранить
          </button>
          <button
            type="button"
            disabled={!dirty || busy}
            onClick={() => {
              setDraft(assigned);
              setMessage("");
            }}
          >
            Отменить изменения
          </button>
        </div>
      )}
      {message && <small role={failed ? "alert" : "status"}>{message}</small>}
    </div>
  );
}
