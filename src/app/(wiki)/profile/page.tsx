import Link from "next/link";
import { allows, roleNames } from "@/domain/accounts";
import { requirePageAccount } from "@/server/auth";
import { listStates } from "@/server/game-states";

export default async function Profile() {
  const account = await requirePageAccount();
  const states = await listStates(account, true);
  return (
    <section className="game-office">
      <h1>Профиль</h1>
      <dl className="game-facts">
        <div>
          <dt>Логин</dt>
          <dd>{account.handle}</dd>
        </div>
        <div>
          <dt>Дата регистрации</dt>
          <dd>
            {new Date(account.created_at).toLocaleDateString("ru-RU", {
              timeZone: "UTC",
            })}
          </dd>
        </div>
        <div>
          <dt>Роли</dt>
          <dd>
            {account.roles
              .map((role) => account.role_labels[role] ?? roleNames[role])
              .join(", ") || "Роли не назначены"}
          </dd>
        </div>
      </dl>
      <h2>Мои государства</h2>
      {states.length ? (
        <ul className="game-links">
          {states.slice(0, 10).map((state) => (
            <li key={state.id}>
              <Link href={"/states/" + state.id}>{state.name}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>Государств пока нет.</p>
      )}
      <nav className="game-actions" aria-label="Действия профиля">
        <Link className="button" href="/states?view=mine">
          Мои государства
        </Link>
        {allows(account, "state.create") && (
          <Link className="button" href="/states/new">
            Создать государство
          </Link>
        )}
        {allows(account, "wiki.article.edit") && (
          <Link className="button" href="/admin">
            Редакция
          </Link>
        )}
      </nav>
    </section>
  );
}
