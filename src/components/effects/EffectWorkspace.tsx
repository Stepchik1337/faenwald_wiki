import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import {
  ActionMenu,
  DataTable,
  FilterBar,
  PageHeading,
  SearchField,
  Tabs,
  StatusBadge,
  EmptyState,
  Pagination,
} from "@/components/ui/Workspace";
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
  account,
}: {
  data: NonNullable<Awaited<ReturnType<typeof listEffects>>>;
  rules?: ReactNode;
  account?: string;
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
      <PageHeading title="Игровые модификаторы" />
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
      <Tabs label="Статусы модификаторов">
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
      </Tabs>
      <FilterBar
        action={path}
        reset={path}
        key={link("page", filter.page)}
        filters={filter}
        account={account}
        count={{
          shown: Math.min(30, entries.length),
          more: entries.length > 30,
        }}
      >
        <SearchField
          label="Поиск по названию"
          name="q"
          maxLength={120}
          defaultValue={filter.q}
        />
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
          <button className="button">
            <ActionIcon name="filter" />
            Применить фильтры
          </button>
        </div>
      </FilterBar>
      {!groups.size && (
        <EmptyState>Модификаторов по выбранным условиям нет.</EmptyState>
      )}
      {[...groups.values()].map((items) => (
        <section className="effect-group" key={items[0].metric_id}>
          <h2>{items[0].metric_name}</h2>
          <DataTable label={items[0].metric_name}>
            <thead>
              <tr>
                <th>Модификатор</th>
                <th>Статус</th>
                <th className="fw-number">Величина</th>
                <th>Сведения и переходы</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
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
                  <tr key={item.effect_id}>
                    <th scope="row">
                      <h3>
                        {data.canHistory ? (
                          <Link
                            href={
                              `/effects/${item.effect_id}?` +
                              new URLSearchParams({
                                registryFrom: link("page", filter.page),
                              })
                            }
                          >
                            {item.name}
                          </Link>
                        ) : (
                          item.name
                        )}
                      </h3>
                    </th>
                    <td>
                      <StatusBadge
                        tone={
                          item.status === "ACTIVE"
                            ? "positive"
                            : item.status === "PENDING" ||
                                item.status === "PLANNED"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {effectStatuses[item.status]}
                      </StatusBadge>
                      {state && (
                        <small>
                          {item.status !== "ACTIVE"
                            ? "Не действует в выбранном ходу"
                            : item.connected
                              ? "Привязка включена · итог в расчёте"
                              : "Без привязки к экономике"}
                        </small>
                      )}
                    </td>
                    <td className="fw-number">
                      <strong className="effect-value">
                        {effectText(
                          item.direction === "DECREASE"
                            ? -item.magnitude
                            : item.magnitude,
                          item.units,
                          item.dimension,
                        )}
                      </strong>
                    </td>
                    <td>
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
                          <Link
                            href={
                              `/effects/${item.effect_id}?` +
                              new URLSearchParams({
                                registryFrom: link("page", filter.page),
                              })
                            }
                          >
                            История изменений
                          </Link>
                        )}
                      </div>
                    </td>
                    <td>
                      {current &&
                        (data.canConfigure ||
                          data.canRevoke ||
                          data.canCorrect) && (
                          <ActionMenu>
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
                          </ActionMenu>
                        )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </section>
      ))}
      <Pagination
        label="Страницы модификаторов"
        page={filter.page}
        hasNext={entries.length > 30}
        href={(page) => link("page", page)}
      />
    </section>
  );
}
