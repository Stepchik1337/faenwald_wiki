import "dotenv/config";
import { randomUUID } from "node:crypto";
import { db, rows, sql } from "../src/server/db";
import { saveArticle, type Category } from "../src/server/articles";
import type { Actor, Content } from "../src/domain/content";
const [admin] = await rows<Actor>(
  db,
  sql`SELECT id,role,name FROM users WHERE role='Administrator' LIMIT 1`,
);
if (!admin) throw new Error("Создайте администратора перед seed");
if ((await rows(db, sql`SELECT id FROM articles LIMIT 1`)).length)
  throw new Error("Seed выполняется только для пустой базы статей");
const categoryNames = {
  Lore: [
    "География",
    "Государства",
    "История",
    "Народы",
    "Религия",
    "Личности",
    "Династии",
    "Общество",
    "Экономика",
    "Военное дело",
    "Организации",
    "Бестиарий",
    "Терминология",
  ],
  Rules: [
    "Основы игры",
    "Игровые ходы",
    "Очки влияния",
    "Титулы",
    "Дипломатия",
    "Вассалитет",
    "Претензии",
    "Экономика",
    "Реформы",
    "Технологическое развитие",
    "Военное дело",
    "Тактические сражения",
    "Игровые инструменты",
    "Примеры игровых ситуаций",
    "FAQ",
  ],
  Archive: [
    "Исторические документы",
    "Летописи",
    "Хроника игровых событий",
    "Международные договоры",
    "Законы и декреты",
    "Исторические карты",
    "Литературные произведения",
    "Изменения игровых правил",
    "Устаревшие редакции лора",
  ],
};
for (const [space, names] of Object.entries(categoryNames))
  for (const name of names)
    await db.execute(
      sql`INSERT INTO categories(id,name,space) VALUES(${randomUUID()},${name},${space})`,
    );
const categories = await rows<Category>(db, sql`SELECT * FROM categories`);
const tag = randomUUID();
await db.execute(sql`INSERT INTO tags(id,name) VALUES(${tag},'Демонстрация')`);
const concepts = [
  [
    "Фенвальд",
    "faenwald",
    "General article",
    "Lore",
    "Терминология",
    "Авторская средневековая военно-политическая ролевая вселенная.",
  ],
  [
    "Баронство",
    "barony",
    "Game mechanic",
    "Rules",
    "Титулы",
    "Баронство — земельный титул, соответствующий одной провинции.",
  ],
  [
    "Земельные титулы",
    "landed-titles",
    "Game mechanic",
    "Rules",
    "Титулы",
    "В проекте существуют земельные титулы и различные формы владения ими.",
  ],
  [
    "Вассалитет",
    "vassalage",
    "Game mechanic",
    "Rules",
    "Вассалитет",
    "Феодальные отношения входят в число систем проекта. Детальные правила не предоставлены.",
  ],
  [
    "Провинция",
    "province",
    "Province",
    "Lore",
    "География",
    "Провинция соответствует баронству в системе земельных титулов.",
  ],
  [
    "Очки влияния",
    "influence",
    "Game mechanic",
    "Rules",
    "Очки влияния",
    "Очки влияния (ОВ) — одна из игровых систем. Формулы не предоставлены.",
  ],
  [
    "Претензии",
    "claims",
    "Game mechanic",
    "Rules",
    "Претензии",
    "Претензии подразделяются на сильные и слабые.",
  ],
  [
    "Экономическая система",
    "economy",
    "Game mechanic",
    "Rules",
    "Экономика",
    "Экономика и технологическое развитие взаимосвязаны. Формулы не предоставлены.",
  ],
  [
    "Технологическое развитие",
    "technology",
    "Game mechanic",
    "Rules",
    "Технологическое развитие",
    "Технологическое развитие связано с экономическими характеристиками.",
  ],
  [
    "Игровой ход",
    "turn",
    "Game mechanic",
    "Rules",
    "Игровые ходы",
    "Один игровой ход соответствует пяти внутриигровым годам.",
  ],
  [
    "Тестовый документ",
    "demo-document",
    "Document",
    "Archive",
    "Исторические документы",
    "Нейтральный демонстрационный документ для проверки архива.",
  ],
];
const saved = [];
for (const [title, slug, type, space, cat, description] of concepts) {
  const c: Content = {
    title,
    slug,
    description,
    markdown: `## Обзор\n\n${description}\n\n## Статус материала\n\nЭто демонстрационная статья на основе задания. Полное описание ожидает авторской редакции.`,
    space: space as Content["space"],
    categoryId: categories.find((c) => c.space === space && c.name === cat)!.id,
    type: type as Content["type"],
    canonicity: "In development",
    access: "Public",
    knowledge: "Common knowledge",
    source: "Objective fact",
    aliases: title === "Очки влияния" ? ["ОВ"] : [],
    tagIds: [tag],
    metadata: {},
    demo: true,
    relations: [],
  };
  saved.push(await saveArticle(c, admin, { publish: true }));
}
const barony = saved[1],
  province = saved[4];
await saveArticle(
  {
    ...barony.draft,
    markdown:
      barony.draft.markdown +
      `\n\nСм. [[${province.public_id}|Провинция]] и [[Земельные титулы]].`,
    relations: [
      { target: province.public_id, type: "related_to", metadata: {} },
    ],
  },
  admin,
  { id: barony.id, version: barony.version, publish: true },
);
for (const [title, access, publish] of [
  ["Секретный тестовый материал", "Administrator only", true],
  ["Неопубликованный тестовый материал", "Public", false],
] as const)
  await saveArticle(
    {
      ...saved[0].draft,
      title,
      slug: publish ? "secret-demo" : "draft-demo",
      access,
      markdown: publish
        ? "PRIVATE_SENTINEL_DO_NOT_EXPORT"
        : "DRAFT_SENTINEL_DO_NOT_EXPORT",
    },
    admin,
    { publish },
  );
console.log(
  `Seed created ${saved.length} public articles and 2 access-control fixtures`,
);
process.exit(0);
