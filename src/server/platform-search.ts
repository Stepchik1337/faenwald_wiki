import { allows } from "@/domain/accounts";
import { label } from "@/domain/i18n";
import { normalize } from "@/domain/content";
import { guideTopics } from "@/domain/guide";
import { officeNavigation } from "@/domain/office-navigation";
import { platformSections } from "@/domain/platform";
import {
  playerGuides,
  type PlatformResult,
  type PlatformResults,
} from "@/domain/platform-search";
import { actor, currentAccount } from "./auth";
import { articleUrl, categories } from "./articles";
import { navigation } from "./player-navigation";
import { readPlayer, type Player } from "./player-workspace";
import { search } from "./search";
import { searchWords, searchStem, oneEditApart } from "./search-terms";

type Command = PlatformResult & { keywords?: string; indexed?: boolean };
export function rankCommands(
  commands: Command[],
  query: string,
): PlatformResult[] {
  const q = normalize(query);
  const terms = searchWords(q);
  const guideIntent = /^как\s/.test(q);
  function score(c: Command) {
    if (!q) return 1;
    const title = normalize(c.title),
      aliases = normalize(c.keywords ?? "");
    if (title === q) return 100;
    if (aliases === q) return c.href === "/states/calculator" ? 100 : 90;
    if (title.includes(q)) return 80;
    const words = searchWords(title + " " + aliases);
    if (
      terms.length &&
      terms.every((t) =>
        words.some(
          (w) =>
            w.startsWith(t) ||
            searchStem(w) === searchStem(t) ||
            (t.length >= 4 && oneEditApart(t, w)),
        ),
      )
    )
      return 60;
    return c.indexed ? 10 : 0;
  }
  const groups = new Map<string, PlatformResult[]>();
  const ranked = commands
    .map((c) => ({ c, value: score(c) }))
    .filter((r) => r.value > 0)
    .sort(
      (a, b) =>
        b.value - a.value ||
        (guideIntent
          ? Number(b.c.group === "Руководства") -
            Number(a.c.group === "Руководства")
          : 0),
    );
  for (const { c } of ranked) {
    const list = groups.get(c.group) ?? [];
    if (list.length < 5)
      list.push({
        id: c.id,
        title: c.title,
        icon: c.icon,
        group: c.group,
        detail: c.detail.slice(0, 120),
        href: c.href,
      });
    groups.set(c.group, list);
  }
  return [...groups.values()].flat();
}

export function commandsFor(player: Player | null, context: string): Command[] {
  const commands: Command[] = [];
  function add(
    href: string,
    title: string,
    detail: string,
    icon: Command["icon"],
    keywords = "",
    group: Command["group"] = "Разделы",
  ) {
    commands.push({ id: href, href, title, detail, icon, keywords, group });
  }
  const account = player?.account;
  if (account && allows(account, "state.create"))
    add(
      "/states/new",
      "Создать государство",
      "Открыть форму создания",
      "plus",
      "новое создание государства",
      "Действия",
    );
  if (player) {
    const { choices, access, cycles, account } = player;
    // Without an explicit selection expose only the union of permitted destinations.
    const choose = !context && choices.length > 1;
    const scoped = new Map<string, Command>();
    for (const state of choices) {
      if (context && state.id !== context) continue;
      const base = "/states/" + state.id;
      function destination(
        path: string,
        title: string,
        icon: Command["icon"],
        keywords = "",
        action = false,
      ) {
        scoped.set((action ? "action" : "section") + path, {
          id: (action ? "action:" : "state:") + path,
          group: action ? "Действия" : "Разделы",
          icon,
          title,
          keywords,
          detail: choose ? "Выберите государство" : state.name,
          href: choose ? null : base + path,
        });
      }
      for (const [key, title, path, icon] of navigation(player, state)) {
        destination(
          path,
          title,
          icon,
          key === "orders"
            ? "государственная канцелярия приказы"
            : key === "reports"
              ? "государственная отчётность отчёты"
              : key === "overview"
                ? "государство " + state.name
                : "",
        );
      }
      if (
        access.orders &&
        allows(account, "orders.create") &&
        state.status !== "ARCHIVED"
      )
        destination(
          "/orders/new",
          "Написать приказ",
          "plus",
          "подать новый приказ",
          true,
        );
      const cycle = cycles.find((c) => c.state_id === state.id);
      if (
        access.reports &&
        allows(account, "reports.submit") &&
        state.status === "ACTIVE" &&
        cycle?.next_id
      )
        destination(
          choose ? "/reports" : "/reports/" + cycle.next_id,
          "Составить отчёт",
          "scroll",
          "заполнить отчёт",
          true,
        );
    }
    commands.push(...scoped.values());
  }
  add(
    "/states/calculator",
    "Экономический калькулятор",
    "Пробный расчёт без сохранения",
    "scales",
    "экономика",
  );
  for (const s of Object.values(platformSections))
    add(
      s.href,
      s.title,
      s.description,
      s.href === "/catalog" ? "book" : "flag",
      s.href === "/catalog"
        ? "энциклопедия вики каталог"
        : s.href === "/map"
          ? "карта"
          : "государства",
    );
  add(
    "/battle",
    "Тактические сражения",
    "Локальная тренировка для двух сторон",
    "shield",
    "тактическая битва боевой прототип гексагональная игра тренировочное сражение",
  );
  add("/", "Главная", "FAENWALD WPG", "home");
  add(
    "/states/analytics",
    "Мировая статистика",
    "Сравнение государств",
    "chart",
    "аналитика",
  );
  if (account) {
    add(
      "/profile",
      "Профиль",
      "Личный кабинет игрока",
      "users",
      "личный кабинет аккаунт",
    );
    add(
      "/profile#my-states",
      "Мои государства",
      "Государства под вашим управлением",
      "flag",
    );
    if (allows(account, "reforms.read"))
      add("/states/reforms", "Справочник реформ", "Игровые реформы", "scales");
    for (const group of officeNavigation(account))
      for (const l of group.links) {
        const action =
          l.href === "/admin/new" ||
          l.href === "/manage/reforms" ||
          (l.href === "/manage/roles" &&
            account.roles.includes("SUPERADMIN") &&
            allows(account, "roles.manage"));
        const title =
          action && l.href === "/manage/reforms"
            ? "Настроить критерии реформ"
            : action && l.href === "/manage/roles"
              ? "Открыть редактор ролей"
              : l.label;
        add(
          l.href,
          title,
          "Управление · " + group.label,
          l.icon,
          l.label,
          action ? "Действия" : "Разделы",
        );
      }
  } else {
    add("/login", "Войти", "Личный кабинет", "users");
    add("/register", "Регистрация", "Создать аккаунт", "plus");
  }
  for (const g of playerGuides)
    add("/help#" + g.id, g.title, g.text, "book", g.keywords, "Руководства");
  if (account && allows(account, "wiki.article.read.restricted"))
    for (const g of guideTopics)
      add(
        "/admin/guide#" + g.id,
        g.title,
        g.intro,
        "book",
        "руководство администратора",
        "Руководства",
      );
  return commands;
}
export async function platformSearch(
  q: string,
  context: string,
): Promise<PlatformResults> {
  const account = await currentAccount();
  const [player, hits, cats] = await Promise.all([
    account ? readPlayer(account.id, null, false) : null,
    q ? search({ q }, await actor()) : null,
    q ? categories() : [],
  ]);
  const commands = commandsFor(player, context);
  for (const a of hits?.articles ?? [])
    commands.push({
      id: a.public_id,
      title: a.content.title,
      detail: a.content.description,
      href: articleUrl(a),
      group: "Энциклопедия",
      keywords: a.content.aliases.join(" "),
      indexed: true,
      icon: "book",
    });
  for (const c of cats)
    commands.push({
      id: c.id,
      title: c.name,
      detail: "Категория · " + label(c.space),
      href: "/categories/" + c.id,
      group: "Энциклопедия",
      icon: "layers",
    });
  return {
    results: rankCommands(commands, q),
    states: player?.choices.map(({ id, name }) => ({ id, name })) ?? [],
  };
}
