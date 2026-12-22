import { redirect } from "next/navigation";
import { visibleArticles } from "@/server/reading";
import { articleUrl } from "@/server/articles";

export default async function Random() {
  const articles = await visibleArticles();
  redirect(
    articles.length
      ? articleUrl(articles[Math.floor(Math.random() * articles.length)])
      : "/catalog",
  );
}
