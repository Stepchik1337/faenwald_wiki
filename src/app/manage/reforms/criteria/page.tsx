import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageAccount } from "@/server/auth";
import { readReformGuide } from "@/server/reforms";
import { CriteriaEditor } from "@/components/reforms/Settings";
import { CriteriaList } from "@/components/reforms/Evaluation";
import "@/components/reforms/reforms.css";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ version?: string }>;
}) {
  const actor = await requirePageAccount();
  const version = Number((await searchParams).version);
  const data = await readReformGuide(
    actor.id,
    true,
    Number.isSafeInteger(version) && version > 0 ? version : undefined,
  );
  if (!data?.draft) notFound();
  return (
    <section className="game-office reform-office">
      <Link href="/manage/reforms">← Реформы и эффекты</Link>
      <h1>Критерии оценки реформ</h1>
      {data.criteria ? (
        <details>
          <summary>
            Опубликованный набор · версия {data.criteria.version}
          </summary>
          <CriteriaList criteria={data.criteria.criteria} />
        </details>
      ) : (
        <p>Критерии пока не опубликованы.</p>
      )}
      {data.versions.length > 0 && (
        <details open={Boolean(data.historical)}>
          <summary>Предыдущие публикации</summary>
          <ul>
            {data.versions.map((row) => (
              <li key={row.version}>
                <Link href={`?version=${row.version}`}>
                  Версия {row.version}
                </Link>{" "}
                · {row.published_at.slice(0, 10)} UTC
              </li>
            ))}
          </ul>
          {data.historical && (
            <CriteriaList criteria={data.historical.criteria} />
          )}
        </details>
      )}
      <CriteriaEditor
        initial={data.draft.criteria}
        initialVersion={data.draft.version}
      />
    </section>
  );
}
