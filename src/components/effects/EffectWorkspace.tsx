import type { ReactNode } from "react";
import Link from "next/link";
import { effectStatuses, sourceNames } from "@/domain/game-effects";
import { effectText } from "@/domain/reforms";
import type { listEffects } from "@/server/game-effects";
import { EffectEditor } from "./EffectEditor";
import "./effects.css";

export function EffectWorkspace({
  data,
  rules,
}: {
  data: NonNullable<Awaited<ReturnType<typeof listEffects>>>;
  rules?: ReactNode;
}) {
  const { state, filter, turn, at, entries } = data;
  const path = state ? `/states/${state.id}/effects` : "/manage/effects";
  const values = Object.entries(filter)
    .filter(([key, value]) => key !== "page" && value !== undefined)
    .map(([key, value]) => [key, String(value)]);
  function link(key: string, value: string | number) {
    const params = new URLSearchParams(values);
    if (value) params.set(key, String(value));
    else params.delete(key);
    return path + "?" + params;
  }
  const groups = Map.groupBy(entries.slice(0, 30), (item) => item.metric_id);
  const tabs = {
    ACTIVE: "Активные",
    PLANNED: "Запланированные",
    PENDING: "Ожидающие настройки",
    HISTORY: "История",
  } as const;
  const editorProps = { turn, metrics: data.metrics, states: data.states };
  return (
    <section className="game-office effect-workspace">
      <nav className="game-actions">
        {state && <Link href={`/states/${state.id}`}>← {state.name}</Link>}
        <Link href="/states/reforms">Справочник реформ</Link>
      </nav>
      <h1>Игровые модификаторы</h1>
      <p>
        {turn === null
          ? "Игровой календарь ещё не запущен."
          : `Текущий ход · ${turn}`}
        {filter.turn && ` · Просмотр на ход ${at}`}
      </p>
      <p>
        Экономика учитывает действующие эффекты с включённой привязкой для
        выбранного хода.
      </p>
      {rules}
      {data.canGrant && <EffectEditor action="grant" {...editorProps} />}
      <nav
        className="game-actions effect-tabs"
        aria-label="Статусы модификаторов"
      >
        <Link
          href={link("status", "")}
          aria-current={!filter.status ? "page" : undefined}
        >
          Все
        </Link>
        {Object.entries(tabs)
          .filter(([key]) => key !== "HISTORY" || data.canHistory)
          .map(([key, label]) => (
            <Link
              key={key}
              href={link("status", key)}
              aria-current={filter.status === key ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
      </nav>
      <form className="effect-filters" action={path}>
        <label>
          Поиск по названию
          <input name="q" maxLength={120} defaultValue={filter.q} />
        </label>
        {!state && (
          <>
            <label>
              Государство
              <select name="state" defaultValue={filter.state ?? ""}>
                <option value="">Все государства</option>
                {data.states.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Игровой показатель
              <select name="metric" defaultValue={filter.metric ?? ""}>
                <option value="">Все показатели</option>
                {data.metrics.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          Источник
          <select name="source" defaultValue={filter.source ?? ""}>
            <option value="">Все источники</option>
            {Object.entries(sourceNames).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Статус
          <select name="status" defaultValue={filter.status ?? ""}>
            <option value="">Все статусы</option>
            {Object.entries(effectStatuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
            <option value="HISTORY">Завершённые и отменённые</option>
          </select>
        </label>
        <label>
          Игровой ход
          <input
            name="turn"
            type="number"
            step={1}
            min={1}
            defaultValue={filter.turn}
            placeholder="Текущий ход"
          />
        </label>
        <div className="game-actions">
          <button className="button">Применить фильтры</button>
          <Link href={path}>Сбросить</Link>
        </div>
      </form>
      {!groups.size && <p>Модификаторов по выбранным условиям нет.</p>}
      {[...groups.values()].map((items) => (
        <section className="effect-group" key={items[0].metric_id}>
          <h2>{items[0].metric_name}</h2>
          <div className="effect-cards">
            {items.map((item) => {
              const current = at === turn;
              const open =
                item.status !== "REVOKED" && item.status !== "EXPIRED";
              const length =
                item.start_turn !== null && item.end_turn !== null
                  ? item.end_turn - item.start_turn + 1
                  : null;
              const remaining =
                item.end_turn === null || item.start_turn === null
                  ? null
                  : Math.max(
                      0,
                      item.end_turn - Math.max(at, item.start_turn) + 1,
                    );
              return (
                <article
                  className="effect-card"
                  key={item.effect_id}
                  data-status={item.status}
                >
                  <div className="effect-heading">
                    <h3>{item.name}</h3>
                    <span>{effectStatuses[item.status]}</span>
                  </div>
                  <p>
                    <strong className="effect-value">
                      {effectText(
                        item.direction === "DECREASE"
                          ? -item.magnitude
                          : item.magnitude,
                        item.units,
                        item.dimension,
                      )}
                    </strong>{" "}
                    {item.direction === "DECREASE"
                      ? "Уменьшение"
                      : "Увеличение"}
                  </p>
                  {item.description && (
                    <p className="effect-description">{item.description}</p>
                  )}
                  <dl className="effect-facts">
                    {!state && (
                      <div>
                        <dt>Государство</dt>
                        <dd>
                          <Link href={`/states/${item.state_id}`}>
                            {item.state_name}
                          </Link>
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>Источник</dt>
                      <dd>
                        {sourceNames[item.source]} · получен в ходе{" "}
                        {item.received_turn}
                      </dd>
                    </div>
                    <div>
                      <dt>Начало</dt>
                      <dd>
                        {item.start_turn === null
                          ? "Не назначено"
                          : `Ход ${item.start_turn}`}
                      </dd>
                    </div>
                    <div>
                      <dt>Срок</dt>
                      <dd>
                        {item.start_turn === null
                          ? "Не настроен"
                          : item.end_turn === null
                            ? "Постоянный"
                            : `По ход ${item.end_turn} включительно`}
                      </dd>
                    </div>
                  </dl>
                  {length !== null && remaining !== null && open && (
                    <label className="effect-progress">
                      Осталось ходов · {remaining} из {length}
                      <progress value={remaining} max={length} />
                    </label>
                  )}
                  {item.overlap > 1 && item.status === "ACTIVE" && (
                    <p>
                      На показатель действуют {item.overlap} модификатора.
                      Показаны отдельные значения.
                    </p>
                  )}
                  <div className="game-actions">
                    {item.order_id && (
                      <>
                        <Link
                          href={`/states/${item.state_id}/orders/${item.order_id}`}
                        >
                          Приказ
                        </Link>
                        <Link
                          href={`/states/${item.state_id}/orders/${item.order_id}#verdict`}
                        >
                          Вердикт
                        </Link>
                      </>
                    )}
                    {data.canHistory && (
                      <Link href={`/effects/${item.effect_id}`}>
                        История изменений
                      </Link>
                    )}
                  </div>
                  {current &&
                    (data.canConfigure ||
                      data.canRevoke ||
                      data.canCorrect) && (
                      <div className="effect-management">
                        {open && data.canConfigure && (
                          <EffectEditor
                            key={`configure-${item.version}`}
                            action="configure"
                            current={item}
                            {...editorProps}
                          />
                        )}
                        {item.status !== "REVOKED" &&
                          item.source === "MANUAL" &&
                          data.canCorrect && (
                            <EffectEditor
                              key={`correct-${item.version}`}
                              action="correct"
                              current={item}
                              {...editorProps}
                            />
                          )}
                        {item.source === "REFORM" &&
                          item.order_id &&
                          data.canCorrect && (
                            <Link href={`/manage/orders/${item.order_id}`}>
                              Исправить в вердикте
                            </Link>
                          )}
                        {open && data.canRevoke && (
                          <EffectEditor
                            key={`revoke-${item.version}`}
                            action="revoke"
                            current={item}
                            {...editorProps}
                          />
                        )}
                      </div>
                    )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
      <nav className="game-actions" aria-label="Страницы модификаторов">
        {filter.page > 1 && (
          <Link href={link("page", filter.page - 1)}>Предыдущая</Link>
        )}
        {entries.length > 30 && (
          <Link href={link("page", filter.page + 1)}>Следующая</Link>
        )}
      </nav>
    </section>
  );
}
