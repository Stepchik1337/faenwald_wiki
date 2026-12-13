import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { allows, roleNames } from "@/domain/accounts";
import { stateStatusNames } from "@/domain/game-states";
import { requirePageAccount } from "@/server/auth";
import { readPlayer } from "@/server/player-workspace";
import { PlayerShell } from "@/components/player/PlayerShell";
import { PlayerBrief } from "@/components/player/PlayerBrief";
import {
  EmptyState,
  PageHeading,
  SectionPanel,
  StatusBadge,
} from "@/components/ui/Workspace";

export default async function Profile() {
  const user = await requirePageAccount();
  const data = await readPlayer(user.id, null, true);
  if (!data) notFound();
  const { account, choices } = data;
  return (
    <PlayerShell>
      <section className="game-office">
        <PageHeading
          title="Профиль"
          actions={
            allows(account, "state.create") && (
              <Link className="button primary" href="/states/new">
                <ActionIcon name="plus" />
                Создать государство
              </Link>
            )
          }
        >
          <p>
            <strong>{account.handle}</strong> ·{" "}
            {account.roles
              .map((r) => account.role_labels[r] ?? roleNames[r])
              .join(", ") || "Роли не назначены"}{" "}
            · Дата регистрации{" "}
            {new Date(account.created_at).toLocaleDateString("ru-RU", {
              timeZone: "UTC",
            })}
          </p>
        </PageHeading>
        <div id="my-states">
          <SectionPanel title="Мои государства">
            {choices.length ? (
              <ul className="player-lines">
                {choices.map((s) => (
                  <li key={s.id}>
                    <Link prefetch={false} href={"/states/" + s.id}>
                      {s.name}
                    </Link>
                    <span>
                      {s.membership === "OWNER" ? "Владелец" : "Управляющий"} ·{" "}
                      <StatusBadge
                        tone={
                          s.status === "ACTIVE"
                            ? "positive"
                            : s.status === "DRAFT"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {stateStatusNames[s.status]}
                      </StatusBadge>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>
                Нет доступных государств.{" "}
                {allows(account, "state.create")
                  ? "Создайте черновик, чтобы указать правителя, столицу и форму правления."
                  : "После назначения управляющим здесь появится ваше государство."}
              </EmptyState>
            )}
          </SectionPanel>
        </div>
        {choices.length > 0 && <PlayerBrief data={data} />}
        {allows(account, "wiki.article.edit") && (
          <Link href="/admin">Редакция</Link>
        )}
      </section>
    </PlayerShell>
  );
}
