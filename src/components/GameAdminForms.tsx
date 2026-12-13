"use client";

import { GameForm } from "./GameForms";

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
      icon={status === "ACTIVE" ? "check" : "archive"}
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
        icon="shield"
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
