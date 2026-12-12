import Link from "next/link";
import { notFound } from "next/navigation";
import { ListPages, pageNumber } from "@/components/GameStateList";
import { GameTurnBanner } from "@/components/GameTurnBanner";
import { TurnForm } from "@/components/TurnForm";
import { allows } from "@/domain/accounts";
import { formatTurnDate, type GameTurn } from "@/domain/game-turns";
import { requirePageAccount } from "@/server/auth";
import { readTurnOffice } from "@/server/game-turns";

export const metadata = { title: "Игровое время" };

function ScheduleFields({
  years = 5,
  hours,
  timeZone = "UTC",
}: {
  years?: number;
  hours?: number;
  timeZone?: string;
}) {
  return (
    <>
      <label>
        Игровых лет в ходе
        <input
          name="years"
          type="number"
          required
          min={1}
          max={100}
          defaultValue={years}
        />
      </label>
      <label>
        Реальных часов между сменами
        <input
          name="hours"
          type="number"
          required
          min={1}
          max={8760}
          defaultValue={hours}
        />
      </label>
      <label>
        Часовой пояс отображения (IANA)
        <input
          name="timeZone"
          required
          maxLength={80}
          defaultValue={timeZone}
        />
      </label>
    </>
  );
}

function TurnTable({
  turns,
  timeZone,
}: {
  turns: GameTurn[];
  timeZone: string;
}) {
  return (
    <div className="turn-table">
      <table>
        <thead>
          <tr>
            <th>Ход</th>
            <th>Игровые годы</th>
            <th>Начало</th>
            <th>Срок</th>
            <th>Завершён</th>
          </tr>
        </thead>
        <tbody>
          {turns.map((t) => (
            <tr key={t.id}>
              <th scope="row">
                {t.number}
                {t.name && ` · ${t.name}`}
              </th>
              <td>
                {t.start_year}–{t.end_year}
              </td>
              <td>{formatTurnDate(t.starts_at, timeZone)}</td>
              <td>{formatTurnDate(t.ends_at, timeZone)}</td>
              <td>
                {t.completed_at
                  ? formatTurnDate(t.completed_at, timeZone)
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function TurnsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const actor = await requirePageAccount();
  if (!allows(actor, "turns.manage")) notFound();
  const page = pageNumber((await searchParams).page);
  const { settings, active, planned, history } = await readTurnOffice(
    actor.id,
    (page - 1) * 40,
  );
  if (!settings || !active)
    return (
      <section className="game-office">
        <Link href="/manage">← Управление</Link>
        <h1>Игровое время</h1>
        <p>Игровая кампания ещё не началась</p>
        <section className="game-panel">
          <h2>Первый ход</h2>
          <TurnForm
            action="initialize"
            label="Создать календарь и начать первый ход"
          >
            <label>
              Название хода
              <input name="name" maxLength={120} />
            </label>
            <label>
              Начальный игровой год
              <input
                name="startYear"
                type="number"
                required
                min={-100000}
                max={100000}
              />
            </label>
            <label>
              Окончание первого хода (UTC)
              <input name="endsAt" type="datetime-local" required />
            </label>
            <ScheduleFields />
          </TurnForm>
        </section>
      </section>
    );

  const expected = { turnId: active.id, revision: settings.revision };
  const timeZone = settings.time_zone;
  return (
    <section className="game-office">
      <Link href="/manage">← Управление</Link>
      <h1>Игровое время</h1>
      <GameTurnBanner />
      <section className="game-panel">
        <h2>Текущий ход</h2>
        <TurnTable turns={[active]} timeZone={timeZone} />
        <div className="game-actions">
          <TurnForm
            {...expected}
            action={settings.paused_at ? "resume" : "pause"}
            label={
              settings.paused_at
                ? "Возобновить смену ходов"
                : "Приостановить смену ходов"
            }
          />
          <TurnForm
            {...expected}
            action="force"
            label="Завершить ход досрочно"
          />
        </div>
        <TurnForm {...expected} action="extend" label="Продлить ход">
          <label>
            Новый срок (UTC)
            <input name="endsAt" type="datetime-local" required />
          </label>
        </TurnForm>
      </section>
      <section className="game-panel">
        <h2>Запланированный ход</h2>
        {planned && <TurnTable turns={[planned]} timeZone={timeZone} />}
        <p className="muted">Часовой пояс таблиц · {timeZone}</p>
        <TurnForm
          key={settings.revision}
          {...expected}
          action="schedule"
          label="Сохранить расписание"
        >
          <label>
            Название следующего хода
            <input
              name="name"
              maxLength={120}
              defaultValue={planned?.name ?? ""}
            />
          </label>
          <ScheduleFields
            years={settings.years_per_turn}
            hours={settings.interval_hours}
            timeZone={timeZone}
          />
        </TurnForm>
      </section>
      <section className="game-panel">
        <h2>Завершённые ходы</h2>
        {history.length ? (
          <TurnTable turns={history.slice(0, 40)} timeZone={timeZone} />
        ) : (
          <p>Завершённых ходов пока нет.</p>
        )}
        <ListPages
          page={page}
          hasNext={history.length > 40}
          href={(n) => `/manage/turns?page=${n}`}
        />
      </section>
    </section>
  );
}
