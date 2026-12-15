import Link from "next/link";
import { publishedRules } from "@/server/battle-rules";
import {
  ops,
  labels,
  land,
  groups,
  type Param,
  type Land,
} from "@/domain/battle-rules";
export const dynamic = "force-dynamic";
export default async function Page() {
  const edition = await publishedRules(),
    r = edition?.rules;
  return (
    <main
      className="game-office"
      style={{ maxWidth: 1040, margin: "auto", padding: 18 }}
    >
      <Link href="/battle">← К сражениям</Link>
      <h1>Боевая конституция</h1>
      {!r ? (
        <p>Редакция пока не опубликована. Действуют правила прототипа.</p>
      ) : (
        <>
          <p>
            Экспериментальная редакция № {edition.id} ·{" "}
            {r.winter ? "Зима" : "Без льда"} · Инициатива по скорости, затем{" "}
            {r.priority.map((g) => groups[g]).join(" → ")}. Первыми при
            равенстве ходят {r.blueFirst ? "синие" : "красные"}.
          </p>
          <p>
            В новых боях атака пропорциональна начальной численности и доле текущего здоровья.
            Дополнительного штрафа при 50% здоровья нет. В ранее начатых боях
            сохранено историческое ослабление {r.inclusive ? "на пороге и ниже" : "строго ниже порога"} ·{" "}
            {r.params.threshold}% здоровья.
          </p>
          <h2>Отряды · 100 человек</h2>
          {r.troops.map((t) => (
            <details key={t.id}>
              <summary>
                {t.name} · {t.speed} ОД
              </summary>
              Здоровье {t.health} · Атака {t.attack} · Мораль {t.morale} ·
              Золото {t.cost ?? "нет прямого найма"} · {t.requirement}
            </details>
          ))}
          <h2>Местность</h2>
          {(Object.keys(land) as Land[]).map((k) => (
            <p key={k}>
              {land[k]} ·{" "}
              {r.terrain[k].pass || (k === "water" && r.winter)
                ? r.terrain[k].cost + " ОД"
                : "непроходимо"}{" "}
              · высота {r.terrain[k].height}
            </p>
          ))}
          <h2>Параметры редакции</h2>
          {(Object.keys(labels) as Param[]).map(
            (k) =>
              r.params[k] >= 0 && (
                <p key={k}>
                  {labels[k].split(" (")[0]} · {r.params[k]}
                </p>
              ),
          )}
          <h2>Эффекты</h2>
          {r.mods
            .filter((m) => m.enabled)
            .map((m, i) => (
              <p key={i}>
                {m.name} · {ops[m.op]} {m.value} · {m.source}
              </p>
            ))}
        </>
      )}
    </main>
  );
}
