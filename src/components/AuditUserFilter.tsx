"use client";

import { useEffect, useState } from "react";

type UserChoice = { id: string; login: string | null };

export function AuditUserFilter({
  initial,
  selected,
}: {
  initial: UserChoice[];
  selected: string;
}) {
  const [query, setQuery] = useState("");
  const [value, setValue] = useState(selected);
  const [options, setOptions] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState(
    initial.find((user) => user.id === selected),
  );

  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const response = await fetch(
          "/api/game-admin?audit-user=" + encodeURIComponent(query),
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error();
        setOptions(await response.json());
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 200);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [query]);

  const choices = [...(query.trim() ? options : initial)];
  if (picked && !choices.some(({ id }) => id === picked.id))
    choices.push(picked);
  choices.sort((a, b) => (a.login ?? "").localeCompare(b.login ?? "", "ru"));
  return (
    <div className="game-audit-filter">
      <label>
        Поиск по игровому логину
        <input
          type="search"
          maxLength={32}
          value={query}
          onChange={(event) => {
            setOptions([]);
            setFailed(false);
            setQuery(event.target.value);
          }}
        />
      </label>
      <label>
        Пользователь
        <select
          name="user"
          value={value}
          onChange={(event) => {
            const id = event.target.value;
            setValue(id);
            setPicked(choices.find((user) => user.id === id));
          }}
        >
          <option value="">Все пользователи</option>
          {choices.map(({ id, login }) => (
            <option key={id} value={id}>
              {login ?? "Без игрового логина"}
            </option>
          ))}
        </select>
      </label>
      {failed && <small role="alert">Не удалось найти пользователей.</small>}
    </div>
  );
}
