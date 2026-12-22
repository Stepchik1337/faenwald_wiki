"use client";
import { useState } from "react";
import { readGrid, writeGrid } from "@/domain/wiki-table";
import { Dialog } from "./Dialog";
export function GridPanel({
  source,
  apply,
  close,
}: {
  source: string;
  apply: (markdown: string) => void;
  close: () => void;
}) {
  const [initial] = useState(() => readGrid(source));
  const [rows, setRows] = useState(
    initial?.rows ?? [
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
  );
  const columns = rows[0].length;
  return (
    <Dialog
      wide
      title={source ? "Изменить таблицу" : "Вставить таблицу"}
      onClose={close}
    >
      <p>
        Первая строка — заголовки столбцов. Перемещайтесь между ячейками
        клавишей Tab.
      </p>
      <div className="wiki-table">
        <table>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>
                    <input
                      aria-label={`Строка ${i + 1}, столбец ${j + 1}`}
                      value={cell}
                      onChange={(e) =>
                        setRows(
                          rows.map((r, n) =>
                            n === i
                              ? r.map((v, k) => (k === j ? e.target.value : v))
                              : r,
                          ),
                        )
                      }
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button
          type="button"
          disabled={rows.length >= 101}
          onClick={() => setRows([...rows, Array(columns).fill("")])}
        >
          ＋ Строка
        </button>
        <button
          type="button"
          disabled={columns >= 12}
          onClick={() => setRows(rows.map((row) => [...row, ""]))}
        >
          ＋ Столбец
        </button>
        <button
          type="button"
          disabled={rows.length <= 1}
          onClick={() => {
            if (
              !rows.at(-1)?.some(Boolean) ||
              confirm("Удалить последнюю строку с данными?")
            )
              setRows(rows.slice(0, -1));
          }}
        >
          − Строка
        </button>
        <button
          type="button"
          disabled={columns <= 1}
          onClick={() => {
            if (
              !rows.some((row) => row.at(-1)) ||
              confirm("Удалить последний столбец с данными?")
            )
              setRows(rows.map((row) => row.slice(0, -1)));
          }}
        >
          − Столбец
        </button>
        <button
          className="primary"
          type="button"
          disabled={!rows[0].every((v) => v.trim())}
          onClick={() => apply(writeGrid(rows, initial?.align ?? []))}
        >
          Применить таблицу
        </button>
      </div>
    </Dialog>
  );
}
