import { requirePageActor } from "@/server/auth";
import { categories, tags } from "@/server/articles";
import { Taxonomy } from "@/components/Taxonomy";
export default async function TaxonomyPage() {
  await requirePageActor(true);
  return (
    <>
      <h1>Категории и теги</h1>
      <Taxonomy categories={await categories()} tags={await tags()} />
    </>
  );
}
