"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FormattingToolbar } from "./FormattingToolbar";
import { useMarkdownEditor } from "./useMarkdownEditor";
import { Dialog } from "./Dialog";
import { Markdown, type LinkTarget } from "./Markdown";
import { emptyContent, titleSlug } from "@/domain/default-content";
import {
  types,
  canons,
  accesses,
  type Content,
  type Article,
  type Role,
} from "@/domain/content";
import { label } from "@/domain/i18n";
type Props = {
  articleId?: string;
  categoryId?: string;
  space?: Content["space"];
  categoryName?: string;
  role: Role;
  canPublish: boolean;
  targets: LinkTarget[];
  tags: { id: string; name: string }[];
  trigger?: string;
};
export function QuickArticleEditor(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className={"context-create " + (props.articleId ? "" : "primary")}
        onClick={() => setOpen(true)}
      >
        <ActionIcon name={props.articleId ? "edit" : "plus"} />
        {props.trigger ||
          (props.articleId ? "Редактировать" : "Создать статью")}
      </button>
      {open && <Composer {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
function Composer({
  articleId,
  categoryId,
  space,
  categoryName,
  role,
  canPublish,
  targets,
  tags,
  onClose,
}: Props & { onClose: () => void }) {
  const router = useRouter();
  const [record, setRecord] = useState<Article | null>(null),
    [content, setContent] = useState<Content>(() =>
      emptyContent(space, categoryId || null),
    );
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(Boolean(articleId)),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [view, setView] = useState<"write" | "preview">("write");
  const area = useRef<HTMLTextAreaElement>(null);
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!articleId) return;
    const controller = new AbortController();
    fetch("/api/admin/articles/" + articleId, { signal: controller.signal })
      .then(async (r) => {
        const a = await r.json();
        if (!r.ok) throw new Error(a.error);
        setRecord(a);
        setContent(a.draft);
        setLoading(false);
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [articleId]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function close() {
    if (busy) return;
    if (!dirty || confirm("Закрыть без сохранения изменений?")) onClose();
  }
  function update<K extends keyof Content>(key: K, value: Content[K]) {
    setContent((c) => ({ ...c, [key]: value }));
    setDirty(true);
    setNotice("");
  }
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const editing = useMarkdownEditor(area, content.markdown, (value) =>
    update("markdown", value),
  );
  async function save(publish = false) {
    if (loading || busy || imagePanelOpen || (articleId && !record)) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: publish ? "publish" : "save",
          id: record?.id,
          version: record?.version,
          content,
          comment: "Редактирование со страницы вики",
        }),
      });
      const next = await r.json();
      if (!r.ok) throw new Error(next.error);
      setRecord(next);
      setContent(next.draft);
      setDirty(false);
      setNotice(
        publish
          ? "Статья опубликована. Страница вики обновлена."
          : "Черновик сохранён. Читатели пока видят прежнюю публикацию.",
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }
  saveRef.current = () => void save();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const fullEditor = record
    ? "/admin/edit/" + record.id
    : "/admin/new" + (categoryId ? "?category=" + categoryId : "");
  return (
    <Dialog
      wide
      title={
        articleId
          ? "Редактировать статью"
          : "Новая статья в разделе «" +
            (categoryName || label(space || "Lore")) +
            "»"
      }
      onClose={close}
    >
      <div className="composer-intro">
        <span>
          {categoryName || label(content.space)} ·{" "}
          {record ? label(record.status) : "Новый черновик"}
        </span>
        <Link
          href="/admin/guide"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Открыть руководство в новой вкладке"
        >
          ? Как это работает
        </Link>
      </div>
      {loading ? (
        <p role="status">Загружаем рабочую редакцию…</p>
      ) : (
        <>
          <fieldset
            disabled={busy || Boolean(articleId && !record)}
            className="composer-fields"
          >
            <label>
              Название статьи
              <input
                data-autofocus
                value={content.title}
                maxLength={200}
                onChange={(e) => {
                  const title = e.target.value;
                  setContent((c) => ({
                    ...c,
                    title,
                    slug:
                      !c.slug || c.slug === titleSlug(c.title)
                        ? titleSlug(title)
                        : c.slug,
                  }));
                  setDirty(true);
                }}
              />
            </label>
            <label>
              Краткое описание
              <textarea
                aria-label="Краткое описание"
                rows={2}
                value={content.description}
                onChange={(e) => update("description", e.target.value)}
              />
            </label>
            <div
              className="composer-tabs"
              role="group"
              aria-label="Вид быстрого редактора"
            >
              <button
                aria-pressed={view === "write"}
                onClick={() => setView("write")}
              >
                Написать
              </button>
              <button
                disabled={imagePanelOpen}
                aria-pressed={view === "preview"}
                onClick={() => {
                  setImagePanelOpen(false);
                  setView("preview");
                }}
              >
                Посмотреть
              </button>
            </div>
            {view === "write" ? (
              <>
                <FormattingToolbar
                  editor={editing}
                  targets={targets}
                  onImagePanelChange={setImagePanelOpen}
                />
                <label className="composer-body-label">
                  Текст статьи
                  <textarea
                    aria-label="Текст статьи"
                    ref={area}
                    className="composer-body"
                    value={content.markdown}
                    maxLength={200000}
                    readOnly={imagePanelOpen}
                    onSelect={editing.capture}
                    onBlur={editing.capture}
                    onKeyDown={imagePanelOpen ? undefined : editing.onKeyDown}
                    onChange={editing.onTextChange}
                  />
                </label>
              </>
            ) : (
              <div className="composer-preview">
                <Markdown
                  source={
                    content.markdown ||
                    "Здесь появится предварительный просмотр."
                  }
                  targets={targets}
                />
              </div>
            )}
            <details className="composer-options">
              <summary>Тип, теги и публикация</summary>
              <div className="editor-fields">
                <label>
                  Тип статьи
                  <select
                    value={content.type}
                    onChange={(e) => {
                      if (
                        Object.keys(content.metadata).length &&
                        !confirm(
                          "При смене типа карточка будет очищена. Продолжить?",
                        )
                      )
                        return;
                      setContent((c) => ({
                        ...c,
                        type: e.target.value as Content["type"],
                        metadata: {},
                      }));
                      setDirty(true);
                    }}
                  >
                    {types.map((t) => (
                      <option key={t} value={t}>
                        {label(t)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Каноничность
                  <select
                    value={content.canonicity}
                    onChange={(e) =>
                      update(
                        "canonicity",
                        e.target.value as Content["canonicity"],
                      )
                    }
                  >
                    {canons.map((c) => (
                      <option value={c} key={c}>
                        {label(c)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Кто сможет читать
                  <select
                    value={content.access}
                    onChange={(e) =>
                      update("access", e.target.value as Content["access"])
                    }
                  >
                    {accesses
                      .filter(
                        (a) =>
                          role === "Administrator" ||
                          a !== "Administrator only",
                      )
                      .map((a) => (
                        <option value={a} key={a}>
                          {label(a)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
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
              <label>
                <input
                  type="checkbox"
                  checked={content.demo}
                  onChange={(e) => update("demo", e.target.checked)}
                />
                Демонстрационный материал
              </label>
              <p className="muted">
                Карточка, альтернативные названия, отношения и история доступны
                в полном редакторе.
              </p>
            </details>
          </fieldset>
          <p role="alert" className="error">
            {error}
          </p>
          <p role="status" className="composer-notice">
            {notice ||
              (dirty
                ? "Есть несохранённые изменения"
                : "Можно писать. Ctrl+S / ⌘S сохраняет черновик.")}
          </p>
          <div className="composer-bottom">
            <div>
              <button
                disabled={
                  busy || imagePanelOpen || Boolean(articleId && !record)
                }
                onClick={() => save()}
              >
                <ActionIcon name="save" />
                {busy ? "Сохраняем…" : "Сохранить черновик"}
              </button>
              {canPublish && (
                <button
                  disabled={
                    busy || imagePanelOpen || Boolean(articleId && !record)
                  }
                  className="primary"
                  onClick={() => save(true)}
                >
                  <ActionIcon name="send" />
                  Опубликовать
                </button>
              )}
            </div>
            <div>
              {record?.status === "Published" && (
                <Link
                  className="button"
                  href={
                    "/a/" +
                    record.public_id +
                    "/" +
                    encodeURIComponent(record.published!.slug)
                  }
                  onClick={(e) => {
                    if (
                      dirty &&
                      !confirm("Перейти без сохранения изменений?")
                    ) {
                      e.preventDefault();
                      return;
                    }
                    onClose();
                  }}
                >
                  Открыть статью →
                </Link>
              )}
              <Link
                className="quiet-link"
                href={fullEditor}
                onClick={(e) => {
                  if (dirty && !confirm("Перейти без сохранения изменений?"))
                    e.preventDefault();
                }}
              >
                Полный редактор
              </Link>
            </div>
          </div>
        </>
      )}
    </Dialog>
  );
}
