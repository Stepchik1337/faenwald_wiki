import { sql } from "./db";

export function containsFolded(column: ReturnType<typeof sql>, q: string) {
  if (!q) return sql`1`;
  const upper = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ";
  return sql`instr((WITH RECURSIVE letters(position,label) AS (
    SELECT 1,lower(${column}) UNION ALL
    SELECT position+1,replace(label,substr(${upper},position,1),substr(${upper.toLowerCase()},position,1))
    FROM letters WHERE position<=${upper.length}
  ) SELECT label FROM letters WHERE position=${upper.length + 1}),${q.toLowerCase()})>0`;
}
