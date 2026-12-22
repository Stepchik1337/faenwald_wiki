"use client";
import { ArticleFields } from "./ArticleFields";
import { VisualEditor, type VisualHandle } from "@/components/VisualEditor";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { label } from "@/domain/i18n";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Markdown, type LinkTarget } from "./Markdown";
import {
  spaces,
  types,
  canons,
  accesses,
  knowledge,
  sources,
  type Content,
  type Article,
  type Role,
} from "@/domain/content";
type Category = {
  id: string;
  name: string;
  space: string;
  parent_id: string | null;
};
type Tag = { id: string; name: string };
const empty: Content = {
  title: "",
  slug: "",
  description: "",
  markdown: "",
  space: "Lore",
  categoryId: null,
  type: "General article",
  canonicity: "In development",
  access: "Public",
  knowledge: "Common knowledge",
  source: "Objective fact",
  aliases: [],
  tagIds: [],
  metadata: {},
  demo: false,
  relations: [],
};
export function Logout() {
  return (
    <button onClick={() => signOut({ callbackUrl: "/" })}>
      <ActionIcon name="logout" />
      Выйти
    </button>
  );
}
export function Editor({
  initial,
  categories,
  tags,
  role,
  canPublish,
  canArchive,
  history = [],
  initialMessage = "",
  initialTargets = [],
  initialContent,
}: {
  initialContent?: Content;
  initialTargets?: LinkTarget[];
  initialMessage?: string;
  initial?: Article;
  categories: Category[];
  tags: Tag[];
  role: Role;
  canPublish: boolean;
  canArchive: boolean;
  history?: {
    number: number;
    comment: string;
    created_at: string;
    name: string;
    snapshot: Content;
  }[];
}) {
  const router = useRouter();
  const [article, setArticle] = useState(initial);
  const [content, setContent] = useState<Content>(
    initial?.draft || initialContent || empty,
  );
  const [aliasesInput, setAliasesInput] = useState(content.aliases.join("; "));
  const [compare, setCompare] = useState<number | null>(null);
  const [autoSave, setAutoSave] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState(initialMessage);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"write" | "split" | "preview">("write");
  const saveRef = useRef<() => void>(() => {});
  const [comment, setComment] = useState("");
  const [linkQuery, setLinkQuery] = useState("");
  const [targets, setTargets] = useState<LinkTarget[]>(initialTargets);
  const [linkResults, setLinkResults] = useState<LinkTarget[]>([]);

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest("a");
      if (
        dirty &&
        a &&
        a.href &&
        !a.href.includes("#") &&
        !confirm("Есть несохранённые изменения. Покинуть редактор?")
      )
        e.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
  useEffect(() => {
    if (!linkQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/search?q=" + encodeURIComponent(linkQuery), {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data) => {
          const found: LinkTarget[] = (data.articles || []).map(
            (a: { public_id: string; content: Content }) => ({
              id: a.public_id,
              title: a.content.title,
              description: a.content.description,
              url: `/a/${a.public_id}/${encodeURIComponent(a.content.slug)}`,
            }),
          );
          setLinkResults(found);
          setTargets((current) => [
            ...current,
            ...found.filter((t) => !current.some((c) => c.id === t.id)),
          ]);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [linkQuery]);
  function update<K extends keyof Content>(key: K, value: Content[K]) {
    setContent({ ...content, [key]: value });
    setDirty(true);
  }
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const handle = useRef<VisualHandle>(null);
  const insert = (syntax: string) => handle.current?.insert(syntax);
  async function save(action: string, number?: number) {
    if (imagePanelOpen) {
      setMessage(
        "Сначала примените настройки изображения или закройте панель.",
      );
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id: article?.id,
          version: article?.version,
          number,
          comment,
          content: {
            ...content,
            aliases: aliasesInput
              .split(";")
              .map((s) => s.trim())
              .filter(Boolean),
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.id) {
        setArticle(result);
        setContent(result.draft);
        setAliasesInput(result.draft.aliases.join("; "));
      }
      setDirty(false);
      setMessage(
        action === "save"
          ? "Черновик сохранён. Публичная версия не изменена."
          : "Изменения сохранены.",
      );
      if (!article?.id && result.id)
        router.replace("/admin/edit/" + result.id + "?saved=" + action);
      else router.refresh();
    } catch (e) {
      setAutoSave(false);
      setMessage(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!autoSave || !article || !dirty || busy || imagePanelOpen) return;
    const timer = setTimeout(() => saveRef.current(), 5000);
    return () => clearTimeout(timer);
  }, [autoSave, article, dirty, busy, imagePanelOpen, content, aliasesInput]);
  saveRef.current = () => {
    if (!busy && ready) void save("save");
  };
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <fieldset className="editor-root" disabled={!ready || busy}>
      <div className="editor-savebar">
        <div>
          <strong>
            {busy
              ? "Сохраняем…"
              : dirty
                ? "Есть несохранённые изменения"
                : article
                  ? "Все изменения сохранены"
                  : "Новая статья"}
          </strong>
          <small>
            {label(article?.status || "Draft")} ·{" "}
            {article?.public_id || "Новая статья"}
          </small>
        </div>
        <div className="actions">
          {article && (
            <label className="auto-draft">
              <input
                type="checkbox"
                checked={autoSave}
                onChange={(e) => setAutoSave(e.target.checked)}
              />
              Автосохранение черновика
            </label>
          )}
          <button
            disabled={imagePanelOpen}
            onClick={() => save("save")}
            title="Ctrl+S / ⌘S"
          >
            <ActionIcon name="save" />
            Сохранить черновик
          </button>
          {canPublish && (
            <button
              className="primary"
              disabled={imagePanelOpen}
              onClick={() => save("publish")}
            >
              <ActionIcon name="send" />
              Опубликовать
            </button>
          )}
        </div>
      </div>
      <p role="status" className="editor-feedback">
        {message}
      </p>
      <div className="manuscript-heading">
        {" "}
        <label>
          Название
          <input
            value={content.title}
            onChange={(e) => {
              const title = e.target.value;
              const automatic = content.title
                .toLowerCase()
                .trim()
                .replace(/[^\p{L}\p{N}]+/gu, "-")
                .replace(/^-|-$/g, "");
              setContent({
                ...content,
                title,
                ...(!content.slug || content.slug === automatic
                  ? {
                      slug: title
                        .toLowerCase()
                        .trim()
                        .replace(/[^\p{L}\p{N}]+/gu, "-")
                        .replace(/^-|-$/g, ""),
                    }
                  : {}),
              });
              setDirty(true);
            }}
          />
        </label>
        <label>
          Описание
          <textarea
            aria-label="Описание"
            rows={2}
            value={content.description}
            onChange={(e) => update("description", e.target.value)}
          />
        </label>
      </div>
      <details className="editor-settings">
        <summary>
          Параметры статьи · {label(content.space)} · {label(content.type)}
        </summary>{" "}
        <div className="editor-fields">
          <label>
            Адрес страницы
            <input
              value={content.slug}
              onChange={(e) => update("slug", e.target.value)}
            />
          </label>
          <label>
            Пространство
            <select
              aria-label="Пространство"
              value={content.space}
              onChange={(e) => {
                setContent({
                  ...content,
                  space: e.target.value as Content["space"],
                  categoryId: null,
                });
                setDirty(true);
              }}
            >
              {spaces.map((s) => (
                <option value={s} key={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Категория
            <select
              value={content.categoryId || ""}
              onChange={(e) => update("categoryId", e.target.value || null)}
            >
              <option value="">Без категории</option>
              {categories
                .filter((c) => c.space === content.space)
                .map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Тип
            <select
              value={content.type}
              onChange={(e) => {
                if (
                  Object.keys(content.metadata).length &&
                  !confirm("При смене типа карточка будет очищена. Продолжить?")
                )
                  return;
                setContent({
                  ...content,
                  type: e.target.value as Content["type"],
                  metadata: {},
                });

                setDirty(true);
              }}
            >
              {types.map((t) => (
                <option value={t} key={t}>
                  {label(t)}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              { key: "canonicity", label: "Каноничность", options: canons },
              {
                key: "access",
                label: "Доступ",
                options:
                  role === "Administrator"
                    ? accesses
                    : accesses.filter((a) => a !== "Administrator only"),
              },
              {
                key: "knowledge",
                label: "Внутриигровая известность",
                options: knowledge,
              },
              { key: "source", label: "Тип источника", options: sources },
            ] as const
          ).map((f) => (
            <label key={f.key}>
              {f.label}
              <select
                value={content[f.key]}
                onChange={(e) => update(f.key, e.target.value as never)}
              >
                {f.options.map((o) => (
                  <option value={o} key={o}>
                    {label(o)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Другие названия (через ;)
            <input
              value={aliasesInput}
              onChange={(e) => {
                setAliasesInput(e.target.value);
                setDirty(true);
              }}
            />
          </label>
          <label>
            Обложка (HTTPS URL)
            <input
              value={content.cover || ""}
              onChange={(e) => update("cover", e.target.value || undefined)}
            />
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={content.demo}
            onChange={(e) => update("demo", e.target.checked)}
          />
          Демонстрационный материал
        </label>
        <fieldset>
          <legend>Теги</legend>
          {tags.map((t) => (
            <label key={t.id} className="tag-choice">
              <input
                type="checkbox"
                checked={content.tagIds.includes(t.id)}
                onChange={(e) =>
                  update(
                    "tagIds",
                    e.target.checked
                      ? [...content.tagIds, t.id]
                      : content.tagIds.filter((id) => id !== t.id),
                  )
                }
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      </details>
      <details className="editor-settings">
        <summary>Таблицы, формулы, поиск статей и импорт</summary>{" "}
        <div className="toolbar">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            disabled={imagePanelOpen}
            onClick={() =>
              insert("\n| Поле | Значение |\n| --- | --- |\n| … | … |\n")
            }
          >
            Шаблон таблицы
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            disabled={imagePanelOpen}
            onClick={() => insert("\n$$x = y$$\n")}
          >
            Формула
          </button>
          <label className="button import-article">
            Импорт статьи
            <input
              type="file"
              disabled={imagePanelOpen}
              className="visually-hidden"
              accept=".md,.txt"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 200000) {
                  setMessage("Лимит импорта: 200 КБ");
                  return;
                }
                update("markdown", await file.text());
                setMessage("Статья импортирована. Сохраните изменения.");
              }}
            />
          </label>
        </div>
        <label>
          Вставить ссылку: поиск опубликованных статей
          <input
            value={linkQuery}
            onChange={(e) => setLinkQuery(e.target.value)}
          />
        </label>
        <div className="actions">
          {linkResults.map((t) => (
            <button
              key={t.id}
              disabled={imagePanelOpen}
              onClick={() => insert(`[[${t.id}|${t.title}]]`)}
            >
              {t.title} · {t.id}
            </button>
          ))}
        </div>
      </details>
      <div
        className="editor-view-switch"
        role="group"
        aria-label="Вид редактора"
      >
        {(
          [
            ["write", "Текст"],
            ["split", "Рядом"],
            ["preview", "Предпросмотр"],
          ] as const
        ).map(([key, title]) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() => setView(key)}
          >
            {title}
          </button>
        ))}
      </div>
      <div className={"editor-grid manuscript view-" + view}>
        <div className="manuscript-source">
          <VisualEditor
            ref={handle}
            disabled={!ready || busy}
            label="Текст статьи"
            value={content.markdown}
            change={(v) => update("markdown", v)}
            targets={targets}
            onPanel={setImagePanelOpen}
          />
        </div>
        {view !== "write" && (
          <section className="manuscript-preview">
            <h2>Предварительный просмотр</h2>
            <Markdown source={content.markdown} targets={targets} />
          </section>
        )}
      </div>
      <ArticleFields
        content={content}
        update={update}
        targets={targets}
        advanced
      />
      <label>
        Комментарий к редакции
        <input value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <div className="actions secondary-actions">
        {article && (
          <>
            {canPublish && (
              <button disabled={busy} onClick={() => save("Draft")}>
                Снять с публикации
              </button>
            )}
            {canArchive && (
              <button disabled={busy} onClick={() => save("Archived")}>
                <ActionIcon name="archive" />В архив
              </button>
            )}
          </>
        )}
      </div>

      <h2>История публикаций</h2>
      {history.map((r) => (
        <div key={r.number} className="article-row">
          <strong>Редакция {r.number}</strong>
          <small>
            {r.name} · {String(r.created_at)} · {r.comment}
          </small>
          <details>
            <summary>Посмотреть содержимое редакции</summary>
            <h3>{r.snapshot.title}</h3>
            <Markdown source={r.snapshot.markdown} />
            <pre className="revision-metadata">
              {JSON.stringify(r.snapshot.metadata, null, 2)}
            </pre>
          </details>
          <details
            open={compare === r.number}
            onToggle={(e) => {
              if (e.currentTarget.open) setCompare(r.number);
              else
                setCompare((current) =>
                  current === r.number ? null : current,
                );
            }}
          >
            <summary>Сравнить с рабочей версией</summary>
            {compare === r.number && (
              <div className="compare-versions">
                <section>
                  <h3>Редакция {r.number}</h3>
                  <h4>{r.snapshot.title}</h4>
                  <p>{r.snapshot.description}</p>
                  <Markdown source={r.snapshot.markdown} targets={targets} />
                </section>
                <section>
                  <h3>Рабочая версия</h3>
                  <h4>{content.title}</h4>
                  <p>{content.description}</p>
                  <Markdown source={content.markdown} targets={targets} />
                </section>
              </div>
            )}
          </details>
          {canPublish && (
            <button disabled={busy} onClick={() => save("restore", r.number)}>
              Восстановить как новую публикацию
            </button>
          )}
        </div>
      ))}
    </fieldset>
  );
}
