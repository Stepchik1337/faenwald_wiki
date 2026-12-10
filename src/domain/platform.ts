type PlatformSection = {
  title: string;
  description: string;
  href: `/${string}`;
  action: string;
  accent: "burgundy" | "gold" | "olive";
  number: string;
};

export const platformSections = {
  map: {
    title: "Мир Фенвальда",
    description: "Интерактивная карта государств, фенвальдское полотно войны",
    href: "/map",
    action: "Исследовать",
    accent: "burgundy",
    number: "01",
  },
  catalog: {
    title: "Игровой справочник",
    description:
      "Богатая история нашего великого государства и варварских окрестностей",
    href: "/catalog",
    action: "Открыть",
    accent: "gold",
    number: "02",
  },
  states: {
    title: "Данные о государстве",
    description: "Сводки, отчеты. Рай всякого крючкотворца",
    href: "/states",
    action: "Просмотреть",
    accent: "olive",
    number: "03",
  },
} as const satisfies Record<string, PlatformSection>;
