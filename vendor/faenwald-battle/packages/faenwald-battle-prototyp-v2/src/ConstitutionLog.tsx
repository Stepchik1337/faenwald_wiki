import { breakthroughs, targets } from "./state/campaign";
import { useSignals } from "@preact/signals-react/runtime";
import { useRef, useState } from "react";
import { view, issue, fresh, computer, botTurn } from "./state/battle-state";
import { network, allowed } from "./state/network";
import styles from "./app.module.css";
export function ConstitutionLog() {
  useSignals();
  const dialog = useRef<HTMLDialogElement>(null);
  const [leaders, assign] = useState<Record<string, string>>({});
  const s = view.value,
    x = s.system;
  if (!x) return null;
  const unit = s.units.find((u) => u.id === s.order[s.turnIndex])!,
    side = unit.side;
  return (
    <>
      <button
        className={styles.tab}
        onClick={() => dialog.current?.showModal()}
      >
        {x.result ||
          "Устав " +
            (x.edition.id ? "№ " + x.edition.id : "· тест") +
            " · Журнал"}
      </button>
      <dialog ref={dialog} className={styles.training} aria-label="Журнал боя">
        <button onClick={() => dialog.current?.close()}>Закрыть</button>
        <h2>{x.result || "Ход " + s.round}</h2>
        <p>
          Редакция {x.edition.id || "для испытаний"} ·{" "}
          {x.edition.hash.slice(0, 10)} · {x.field.name}
        </p>
        {!x.result && !botTurn.value && allowed.value && !s.opportunities.length && (
          <div>
            {(["retreat", "surrender", "agree"] as const).map((type, i) => {
              const text = [
                "Отступить",
                "Капитулировать",
                x.offers.length ? "Подтвердить мир" : "Предложить мир",
              ][i];
              return (
                <button
                  key={type}
                  disabled={type === "agree" && x.offers.includes(side)}
                  onClick={() => {
                    if (
                      confirm(
                        (side === "blue" ? "Синие" : "Красные") +
                          " · " +
                          text +
                          "?",
                      )
                    ) {
                      issue({ type });
                      dialog.current?.close();
                    }
                  }}
                >
                  {text}
                </button>
              );
            })}
          </div>
        )}
        {!x.result && !botTurn.value && allowed.value && !s.opportunities.length && (
          <div>
            {x.edition.rules.troops
              .find((v) => v.id === x.flags[unit.id].type)
              ?.abilities.includes("mount") && (
              <button
                onClick={() => {
                  issue({ type: "dismount" });
                  dialog.current?.close();
                }}
              >
                Спешиться · {x.edition.rules.params.dismount} ОД
              </button>
            )}
            {x.horses[unit.cell] && (
              <button
                onClick={() => {
                  issue({ type: "remount" });
                  dialog.current?.close();
                }}
              >
                Оседлать
              </button>
            )}
          </div>
        )}
        {!botTurn.value && allowed.value &&
          breakthroughs(s).map((path) => {
            const key = path[path.length - 2].key;
            return (
              <button
                key={key}
                onClick={() => {
                  issue({ type: "breakthrough", key });
                  dialog.current?.close();
                }}
              >
                Прорыв · вытеснить на {key} ({path.length - 1})
              </button>
            );
          })}
        {!x.result &&
          !botTurn.value && allowed.value &&
          !s.opportunities.length &&
          x.edition.rules.algorithm === 3 &&
          targets({ ...s, system: x }, unit.id, true).map((t) => (
            <button
              key={t.unitId}
              onClick={() => {
                issue({ type: "volley", targetId: t.unitId });
                dialog.current?.close();
              }}
            >
              Навес · {s.units.find((v) => v.id === t.unitId)?.title} · {t.key}
            </button>
          ))}
        {Object.keys(x.horses).map((k) => (
          <p key={k}>Кони · {k}</p>
        ))}
        <h3>Последние события · здоровье / мораль</h3>
        {x.log.length ? (
          x.log.map((v, i) => <p key={i}>{v}</p>)
        ) : (
          <p>Пока нет событий</p>
        )}
        {s.units.map((u) => {
          const k = x.flags[u.id];
          return (
            <p key={u.id}>
              {u.side === "blue" ? "Синие" : "Красные"} · {u.title} ·{" "}
              {k.status === "dead"
                ? "Уничтожен"
                : k.status === "flee"
                  ? "Бегство"
                  : u.stats.health +
                    " / " +
                    u.stats.morale +
                    " · ОД " +
                    u.left +
                    (u.kind === "bow" ? " · стрел " + k.arrows : "")}
            </p>
          );
        })}
        {!network && !computer.value && (
          <>
            <h3>Правители новой тренировки</h3>
            {["blue", "red"].map((key) => (
              <label key={key}>
                {key === "blue" ? "Синие" : "Красные"}
                <select
                  value={leaders[key] ?? ""}
                  onChange={(e) =>
                    assign({ ...leaders, [key]: e.target.value })
                  }
                >
                  <option value="">Без правителя</option>
                  {s.units
                    .filter((u) => u.side === key)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.title} · {u.cell}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <button
              onClick={() => {
                if (confirm("Заменить тренировку?"))
                  void fresh(
                    s.scenarioId,
                    Object.values(leaders).filter(Boolean),
                    x.edition.id === 0 ? x.edition : undefined,
                  )
                    .then(() => dialog.current?.close())
                    .catch((e) => alert(String(e)));
              }}
            >
              Начать заново
            </button>
          </>
        )}
      </dialog>
    </>
  );
}
