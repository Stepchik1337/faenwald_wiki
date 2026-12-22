import Link from "next/link";
import { platformSections } from "@/domain/platform";
import { WikiAtlas } from "@/components/WikiAtlas";
import { atlasPoints } from "@/server/article-index";
import { actor } from "@/server/auth";
const { title } = platformSections.map;
export const metadata = { title };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ focus?: string }>;
}) {
  const points = await atlasPoints(await actor());
  return (
    <>
      <p className="eyebrow">Исторический атлас</p>
      <h1>{title}</h1>
      {points.length ? (
        <WikiAtlas points={points} focus={(await searchParams).focus} />
      ) : (
        <>
          <p className="muted">Раздел находится в разработке.</p>
          <p>
            Пока нет доступных статей с координатами. Точки появятся после
            публикации материалов с заполненной карточкой атласа.
          </p>
        </>
      )}
      <Link href="/chronicle">Хронология →</Link>
    </>
  );
}
