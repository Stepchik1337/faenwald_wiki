import { StateEconomy } from "@/components/economy/StateEconomy";
import { SOCIAL_ORDERS } from "@/domain/economy/constants";
import { publicArticleLinks } from "@/server/articles";

const title = "Экономический калькулятор";
export const metadata = { title };

export default async function Page() {
  const titles = new Set([
    "Экономическая система",
    ...Object.values(SOCIAL_ORDERS).flatMap((orders) =>
      orders.map((order) => order.title),
    ),
  ]);
  const links = await publicArticleLinks(titles);
  return <StateEconomy title={title} links={links} />;
}
