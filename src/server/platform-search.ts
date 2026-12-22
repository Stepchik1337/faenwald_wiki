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

type Command = PlatformResult & {
  keywords?: string;
  phrases?: readonly string[];
  indexed?: boolean;
};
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
    if (title === q || c.phrases?.some((phrase) => normalize(phrase) === q))
      return 100;
    if (aliases === q) return 90;
    if (title.includes(q)) return 80;
    const words = searchWords(
      [title, aliases, ...(c.phrases ?? []).map(normalize)].join(" "),
    );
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
        destinations: c.destinations,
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
    const scoped = new Map<
      string,
      Command & Required<Pick<PlatformResult, "destinations">>
    >();
    const nextTurns = new Map(cycles.map((c) => [c.state_id, c.next_id]));
    for (const state of choices) {
      if (state.status === "ARCHIVED") continue;
      function destination(
        id: string,
        path: string,
        title: string,
        icon: Command["icon"],
        phrases: readonly string[],
        group: Command["group"] = "Разделы",
      ) {
        const command = scoped.get(id) ?? {
          id,
          title,
          icon,
          phrases,
          group,
          href: null,
          detail: "Выберите государство",
          destinations: [],
        };
        command.destinations.push({
          id: state.id,
          name: state.name,
          href: "/states/" + state.id + path,
        });
        scoped.set(id, command);
      }
      for (const [key, title, path, icon] of navigation(player, state)) {
        const phrases = {
          orders: [
            "открыть канцелярию",
            "государственная канцелярия",
            "приказы",
          ],
          reports: [
            "просмотреть отчётность",
            "государственная отчётность",
            "отчёты",
          ],
          effects: ["просмотреть игровые модификаторы"],
          overview: ["открыть кабинет государства"],
          economy: [
            "калькулятор",
            "государственный калькулятор",
            "посчитать экономику",
            "данные экономики",
            "открыть экономику",
          ],
          settings: [],
        }[key];
        destination("state:" + key, path, title, icon, phrases);
      }
      if (
        allows(account, "orders.read.own") &&
        allows(account, "orders.create")
      )
        destination(
          "action:order",
          "/orders/new",
          "Составить приказ",
          "plus",
          [
            "написать приказ",
            "создать приказ",
            "подать приказ",
            "новый приказ",
          ],
          "Действия",
        );
      const next = nextTurns.get(state.id);
      if (
        access.reports &&
        allows(account, "reports.submit") &&
        state.status === "ACTIVE" &&
        next
      )
        destination(
          "action:report",
          "/reports/" + next,
          "Составить отчёт",
          "scroll",
          ["заполнить отчёт"],
          "Действия",
        );
    }
    for (const command of scoped.values()) {
      const list = command.destinations;
      const chosen =
        list.length === 1 ? list[0] : list.find((s) => s.id === context);
      if (chosen) {
        command.href = chosen.href;
        command.detail = "Государство · " + chosen.name;
      }
      if (command.id === "state:overview")
        command.keywords = list.map((s) => s.name).join(" ");
      commands.push(command);
    }
  }
  add("/connections", "Карта связей", "Связанные статьи и родство", "book");
  add("/sections", "Типы материалов", "Разделы энциклопедии", "book");
  add("/chronicle", "Хронология", "События и войны", "book");
  add(
    "/recent",
    "Недавние публикации",
    "Последние материалы энциклопедии",
    "book",
  );
  add("/random", "Случайная статья", "Открыть статью энциклопедии", "book");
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
  owner: string | null,
): Promise<PlatformResults | null> {
  const account = await currentAccount();
  if (owner && owner !== account?.id) return null;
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
  };
}
