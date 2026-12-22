import { beforeAll, describe, it, expect } from "vitest";
import { migrateTurso } from "../scripts/turso-migrations";
import { randomUUID } from "node:crypto";
import type { Content, Actor } from "../src/domain/content";
process.env.TURSO_DATABASE_URL = "file::memory:";
const { db, sql, rows } = await import("../src/server/db");
const {
  saveArticle,
  publicArticles,
  publicArticleLinks,
  restoreRevision,
  changeStatus,
} = await import("../src/server/articles");
const { articleIndex, previewById, articleDetail, linkArticle } =
  await import("../src/server/article-index");
const { search } = await import("../src/server/search");
const { exportKnowledge } = await import("../src/server/export");
const { saveCategory, deleteCategory } = await import("../src/server/taxonomy");
const actor: Actor = { id: randomUUID(), name: "Тест", role: "Administrator" };
const base: Content = {
  title: "Провинция",
  slug: "province",
  description: "Демонстрация",
  markdown: "## Обзор\n\nПровинции и земельные титулы.",
  space: "Lore",
  categoryId: null,
  type: "General article",
  canonicity: "In development",
  access: "Public",
  knowledge: "Common knowledge",
  source: "Objective fact",
  aliases: ["Область"],
  tagIds: [],
  metadata: {},
  demo: true,
  relations: [],
};
beforeAll(async () => {
  await migrateTurso();
  await db.execute(
    sql`INSERT INTO users(id,email,name,password_hash,role) VALUES(${actor.id},'test@example.test','Тест','not-used','Administrator')`,
  );
});
describe("libSQL publication lifecycle", () => {
  it("isolates drafts, resolves links to stable IDs, preserves revisions, detects conflicts", async () => {
    const target = await saveArticle(base, actor, { publish: true });
    let source = await saveArticle(
      {
        ...base,
        title: "Баронство",
        slug: "barony",
        aliases: [],
        markdown: "[[Область#Обзор|Провинция]]",
      },
      actor,
      { publish: true },
    );
    expect(source.published!.markdown).toContain(target.public_id);
    const index = await articleIndex();
    expect(index[0].content).not.toHaveProperty("markdown");
    expect(await previewById(target.public_id)).toEqual({
      id: target.public_id,
      title: base.title,
      description: base.description,
    });
    const detail = await articleDetail(target.public_id);
    expect(
      linkArticle(index, target.public_id, detail)?.backlinks,
    ).toMatchObject([{ id: source.id, label: "Провинция" }]);
    expect(
      linkArticle(
        index.filter((a) => a.id !== source.id),
        target.public_id,
        detail,
      )?.backlinks,
    ).toEqual([]);
    source = await saveArticle(
      { ...source.draft, markdown: "DRAFT_SENTINEL" },
      actor,
      { id: source.id, version: source.version },
    );
    expect(
      (await publicArticles()).find((a) => a.id === source.id)!.content
        .markdown,
    ).not.toContain("DRAFT_SENTINEL");
    await expect(
      saveArticle(base, actor, { id: source.id, version: 1 }),
    ).rejects.toThrow("Конфликт");
    const renamed = await saveArticle(
      { ...target.draft, title: "Переименованная провинция", slug: "renamed" },
      actor,
      { id: target.id, version: target.version, publish: true },
    );
    expect(
      (await publicArticles()).find((a) => a.id === source.id)!.content
        .markdown,
    ).toContain(target.public_id);
    const restored = await restoreRevision(
      target.id,
      1,
      renamed.version,
      actor,
    );
    expect(restored.revision).toBe(3);
    expect(restored.published!.title).toBe(base.title);
  });
  it("prevents private and draft leakage through search, metadata, backlinks and every export", async () => {
    const privateArticle = await saveArticle(
      {
        ...base,
        title: "PRIVATE_SENTINEL",
        slug: "private",
        markdown: "PRIVATE_SENTINEL",
        access: "Administrator only",
      },
      actor,
      { publish: true },
    );
    await saveArticle(
      {
        ...base,
        title: "DRAFT_SENTINEL",
        slug: "draft",
        markdown: "DRAFT_SENTINEL",
      },
      actor,
      {},
    );
    await saveArticle(
      {
        ...base,
        title: "Публичная ссылка",
        slug: "public-link",
        markdown: `[[${privateArticle.public_id}|PRIVATE_SENTINEL]]`,
        metadata: { notes: privateArticle.public_id },
      },
      actor,
      { publish: true },
    );
    const calculatorLinks = await publicArticleLinks(
      new Set(["PRIVATE_SENTINEL", "DRAFT_SENTINEL", "Публичная ссылка"]),
    );
    expect(calculatorLinks).toEqual({
      "Публичная ссылка": expect.stringMatching(/\/public-link$/),
    });
    expect((await search({ q: "PRIVATE_SENTINEL" })).total).toBe(0);
    for (const dto of await publicArticles()) {
      expect(dto).not.toHaveProperty("draft");
      expect(dto).not.toHaveProperty("published");
      expect(dto).not.toHaveProperty("draft_category_id");
    }
    for (const format of ["md", "txt", "json", "zip"]) {
      const result = await exportKnowledge({ format });
      if (typeof result.body === "string") {
        expect(result.body).not.toContain("PRIVATE_SENTINEL");
        expect(result.body).not.toContain("DRAFT_SENTINEL");
        expect(result.body).not.toContain(privateArticle.public_id);
      } else {
        const zip = await (
          await import("jszip")
        ).default.loadAsync(result.body);
        for (const file of Object.values(zip.files))
          expect(await file.async("string")).not.toContain("PRIVATE_SENTINEL");
      }
    }
  });
  it("uses Russian full text morphology and aliases", async () => {
    expect((await search({ q: "провинциями" })).total).toBeGreaterThan(0);
    expect((await search({ q: "провинцыя" })).articles[0].content.title).toBe(
      "Провинция",
    );
    expect((await search({ q: "Область" })).articles[0].content.title).toBe(
      "Провинция",
    );
  });
  it("commits one concurrent edit for a given version", async () => {
    const original = await saveArticle(
      { ...base, title: "Транзакции", slug: "transactions", aliases: [] },
      actor,
      { publish: true },
    );
    const options = {
      id: original.id,
      version: original.version,
      publish: true,
    };
    const edits = await Promise.allSettled([
      saveArticle(
        { ...original.draft, title: "Первая редакция" },
        actor,
        options,
      ),
      saveArticle(
        { ...original.draft, title: "Вторая редакция" },
        actor,
        options,
      ),
    ]);
    expect(edits.map((edit) => edit.status)).toEqual(["fulfilled", "rejected"]);
    expect(await search({ q: "Первая редакция" })).toMatchObject({ total: 1 });
    expect(await search({ q: "Транзакции" })).toMatchObject({ total: 0 });
  });
  it("rejects ambiguous targets and category cycles", async () => {
    await saveArticle(
      { ...base, title: "Дубликат", slug: "duplicate", aliases: ["Область"] },
      actor,
      { publish: true },
    );
    await expect(
      saveArticle(
        {
          ...base,
          title: "Неоднозначная",
          slug: "ambiguous",
          markdown: "[[Область]]",
        },
        actor,
        { publish: true },
      ),
    ).rejects.toThrow("Неоднозначная");
    await saveCategory({ name: "Родитель", space: "Lore", parentId: null });
    const [parent] = await rows<{ id: string }>(
      db,
      sql`SELECT id FROM categories WHERE name='Родитель'`,
    );
    await saveCategory({ name: "Потомок", space: "Lore", parentId: parent.id });
    const [child] = await rows<{ id: string }>(
      db,
      sql`SELECT id FROM categories WHERE name='Потомок'`,
    );
    await expect(
      saveCategory({
        id: parent.id,
        name: "Родитель",
        space: "Lore",
        parentId: child.id,
      }),
    ).rejects.toThrow("Циклическая");
    await expect(deleteCategory(parent.id)).rejects.toThrow("занята");
  });
  it("hides archived articles and rejects excessive traversal", async () => {
    const a = await saveArticle(
      { ...base, title: "Архив", slug: "archive" },
      actor,
      { publish: true },
    );
    await changeStatus(a.id, "Archived", a.version, actor);
    expect((await publicArticles()).some((v) => v.id === a.id)).toBe(false);
    await expect(exportKnowledge({ depth: 10 })).rejects.toThrow();
  });
  it("enforces reader roles and explicit authenticated export scope", async () => {
    const restricted = await saveArticle(
      {
        ...base,
        title: "Ограниченная публикация",
        slug: "restricted-role",
        access: "Restricted",
        aliases: [],
        markdown: "ROLE_RESTRICTED_SENTINEL",
      },
      actor,
      { publish: true },
    );
    const privateArticle = await saveArticle(
      {
        ...base,
        title: "Только администратор",
        slug: "admin-role",
        access: "Administrator only",
        aliases: [],
        markdown: "ROLE_ADMIN_SENTINEL",
      },
      actor,
      { publish: true },
    );
    const editor: Actor = { ...actor, role: "Editor" };
    const visible = (await search({}, editor)).articles.map((a) => a.public_id);
    expect(visible).toContain(restricted.public_id);
    expect(visible).not.toContain(privateArticle.public_id);
    await expect(
      saveArticle(privateArticle.draft, editor, {
        id: privateArticle.id,
        version: privateArticle.version,
      }),
    ).rejects.toThrow();
    await expect(exportKnowledge({ scope: "accessible" })).rejects.toThrow();
    expect(
      (await exportKnowledge({ scope: "accessible" }, editor)).body,
    ).toContain("ROLE_RESTRICTED_SENTINEL");
    expect(
      (await exportKnowledge({ scope: "accessible" }, editor)).body,
    ).not.toContain("ROLE_ADMIN_SENTINEL");
    const adminExport = (await exportKnowledge({ scope: "accessible" }, actor))
      .body;
    expect(adminExport).toContain("ROLE_ADMIN_SENTINEL");
    expect(adminExport).not.toContain("DRAFT_SENTINEL");
  });
  it("allows only one write for concurrent edits with the same version", async () => {
    const a = await saveArticle(
      {
        ...base,
        title: "Параллельное редактирование",
        slug: "concurrent",
        aliases: [],
      },
      actor,
      { publish: true },
    );
    const results = await Promise.allSettled([
      saveArticle({ ...a.draft, description: "Первый редактор" }, actor, {
        id: a.id,
        version: a.version,
      }),
      saveArticle({ ...a.draft, description: "Второй редактор" }, actor, {
        id: a.id,
        version: a.version,
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});

it("moderates comments without leaking proposals, rejected entries or stale revisions", async () => {
  const { feedbackFor, writeFeedback } =
    await import("../src/server/wiki-feedback");
  const article = await saveArticle(
    { ...base, title: "Дискуссия", slug: "discussion", aliases: [] },
    actor,
    { publish: true },
  );
  const identity = { article: article.public_id, revision: article.revision };
  const read = () =>
    feedbackFor(identity.article, identity.revision, null, false);
  for (const kind of ["comment", "proposal"]) {
    await writeFeedback(
      { ...identity, kind, action: "submit", body: "Проверка " + kind },
      actor.id,
      false,
    );
  }
  expect(await read()).toEqual([]);
  const queue = await feedbackFor(
    identity.article,
    identity.revision,
    actor.id,
    true,
  );
  expect(queue).toHaveLength(2);
  for (const item of queue) {
    const review = {
      ...identity,
      id: item.id,
      action: "review",
      decision: "accepted",
    };
    await expect(writeFeedback(review, actor.id, false)).rejects.toMatchObject({
      status: 403,
    });
    await writeFeedback(review, actor.id, true);
    await expect(writeFeedback(review, actor.id, true)).rejects.toMatchObject({
      status: 409,
    });
  }
  expect((await read()).map((row) => row.kind)).toEqual(["comment"]);
  await saveArticle({ ...article.draft, access: "Restricted" }, actor, {
    id: article.id,
    version: article.version,
    publish: true,
  });
  expect(await read()).toEqual([]);
  await expect(
    writeFeedback(
      { ...identity, kind: "comment", action: "submit", body: "Устарело" },
      actor.id,
      false,
    ),
  ).rejects.toMatchObject({ status: 409 });
});
it("atlas and subtype filters respect publication scope", async () => {
  const { atlasPoints } = await import("../src/server/article-index");
  const content = {
    ...base,
    title: "Точка атласа",
    slug: "atlas-point",
    aliases: [],
    metadata: {
      subtype: "Летний двор",
      atlas: { x: 12, y: 34, from: -2, to: 11 },
      bibliography: "Сборник",
    },
  };
  const visible = await saveArticle(content, actor, { publish: true });
  const hidden = await saveArticle(
    {
      ...content,
      title: "Закрытая точка",
      slug: "hidden-point",
      access: "Restricted",
    },
    actor,
    { publish: true },
  );
  expect((await atlasPoints(null)).map((p) => p.id)).toEqual([
    visible.public_id,
  ]);
  expect((await atlasPoints(actor)).map((p) => p.id)).toContain(
    hidden.public_id,
  );
  expect(
    (await search({ subtype: "Летний двор" })).articles.map((a) => a.public_id),
  ).toEqual([visible.public_id]);
  expect((await search({ subtype: "Летний двор", canon: "Canon" })).total).toBe(
    0,
  );
});
