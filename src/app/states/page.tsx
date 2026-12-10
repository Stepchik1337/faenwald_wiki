import { StateEconomy } from "@/components/economy/StateEconomy";
import { SOCIAL_ORDERS } from "@/domain/economy/constants";
import { platformSections } from "@/domain/platform";
import { articleUrl, publicArticles } from "@/server/articles";

const { title } = platformSections.states;
export const metadata = { title };

export default async function Page() {
  const titles = new Set([
    "Экономическая система",
    ...Object.values(SOCIAL_ORDERS).flatMap((orders) =>
      orders.map((order) => order.title),
    ),
  ]);
  const links = Object.fromEntries(
    (await publicArticles())
      .filter((article) => titles.has(article.content.title))
      .map((article) => [article.content.title, articleUrl(article)]),
  );
  return <StateEconomy title={title} links={links} />;
}
