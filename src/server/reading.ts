import { cache } from "react";
import { actor } from "./auth";
import { accessibleArticles } from "./articles";
/** Request-scoped reader. Never call this from public llms endpoints. */
export const visibleArticles = cache(async function visibleArticles() {
  return accessibleArticles(undefined, await actor());
});
export async function editorLinkTargets() {
  return (await visibleArticles()).map((a) => ({
    id: a.public_id,
    title: a.content.title,
    description: a.content.description,
    url: `/a/${a.public_id}/${encodeURIComponent(a.content.slug)}`,
  }));
}
