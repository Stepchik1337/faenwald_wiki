"use client";
import { label } from "@/domain/i18n";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function Taxonomy({
  categories,
  tags,
}: {
  categories: {
    id: string;
    name: string;
    space: string;
    parent_id: string | null;
  }[];
  tags: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState({
    id: "",
    name: "",
    space: "Lore",
    parentId: "",
  });
  const [tag, setTag] = useState({ id: "", name: "" });
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  async function send(payload: Record<string, unknown>) {
    try {
      const r = await fetch("/api/admin/taxonomy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setMessage("Сохранено");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Ошибка");
    }
  }
  return (
    <>
      <h2>Категории</h2>
      <div className="editor-fields">
        <label>
          Редактировать
          <select
            value={category.id}
            onChange={(e) => {
              const c = categories.find((c) => c.id === e.target.value);
              setCategory(
                c
                  ? {
                      id: c.id,
                      name: c.name,
                      space: c.space,
                      parentId: c.parent_id || "",
                    }
                  : { id: "", name: "", space: "Lore", parentId: "" },
              );
            }}
          >
            <option value="">Новая категория</option>
            {categories.map((c) => (
              <option value={c.id} key={c.id}>
                {label(c.space)} / {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Название
          <input
            value={category.name}
            onChange={(e) => setCategory({ ...category, name: e.target.value })}
          />
        </label>
        <label>
          Пространство
          <select
            aria-label="Пространство"
            value={category.space}
            onChange={(e) =>
              setCategory({ ...category, space: e.target.value, parentId: "" })
            }
          >
            {["Lore", "Rules", "Archive"].map((s) => (
              <option value={s} key={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Родитель
          <select
            value={category.parentId}
            onChange={(e) =>
              setCategory({ ...category, parentId: e.target.value })
            }
          >
            <option value="">Корневая категория</option>
            {categories
              .filter((c) => c.space === category.space && c.id !== category.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="actions">
        <button
          onClick={() =>
            send({
              action: "category",
              ...category,
              id: category.id || undefined,
              parentId: category.parentId || null,
            })
          }
        >
          Сохранить категорию
        </button>
        {category.id && (
          <button
            onClick={() => send({ action: "deleteCategory", id: category.id })}
          >
            Удалить незанятую категорию
          </button>
        )}
      </div>
      <h2>Теги</h2>
      <div className="editor-fields">
        <label>
          Редактировать
          <select
            value={tag.id}
            onChange={(e) =>
              setTag(
                tags.find((t) => t.id === e.target.value) || {
                  id: "",
                  name: "",
                },
              )
            }
          >
            <option value="">Новый тег</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Название
          <input
            value={tag.name}
            onChange={(e) => setTag({ ...tag, name: e.target.value })}
          />
        </label>
      </div>
      <button
        onClick={() => send({ action: "tag", ...tag, id: tag.id || undefined })}
      >
        Сохранить тег
      </button>
      <h3>Объединить теги</h3>
      <div className="editor-fields">
        <label>
          Исходный
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">Выберите</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Целевой
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Выберите</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button onClick={() => send({ action: "mergeTag", from, to })}>
        Объединить
      </button>
      <p role="status">{message}</p>
    </>
  );
}
