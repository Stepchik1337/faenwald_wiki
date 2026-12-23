import { Catalogue, type Params } from "../../_library/Catalogue";

import { tags } from "@/server/articles";
import { notFound } from "next/navigation";

export default async function Tag({
  params,
  searchParams,
}: {
  searchParams: Promise<Params>;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = (await tags()).find((t) => t.id === id);
  if (!t) notFound();

  return (
    <Catalogue
      params={{ ...(await searchParams), tag: id }}
      title={"#" + t.name}
    ></Catalogue>
  );
}
