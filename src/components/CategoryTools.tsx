"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "./Dialog";
import type { Category } from "@/server/articles";
export function CategoryTools({
  category,
  categories,
}: {
  category: Category;
  categories: Category[];
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(category.name),
    [parent, setParent] = useState(category.parent_id || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function save() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/taxonomy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "category",
          id: category.id,
          name,
          space: category.space,
          parentId: parent || null,
        }),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="quiet-action"
        onClick={() => {
          setName(category.name);
          setParent(category.parent_id || "");
          setError("");
          setOpen(true);
        }}
      >
        <ActionIcon name="sliders" />
        Настроить раздел
      </button>
      {open && (
        <Dialog
          title="Настройки раздела"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <label>
            Название раздела
            <input
              data-autofocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Родительский раздел
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">Верхний уровень</option>
              {categories
                .filter(
                  (c) => c.id !== category.id && c.space === category.space,
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <p className="muted">
            Статьи сохранят свои адреса и связи при переименовании или
            перемещении раздела.
          </p>
          <p role="alert" className="error">
            {error}
          </p>
          <button className="primary" disabled={busy} onClick={save}>
            {busy ? "Сохраняем…" : "Сохранить раздел"}
          </button>
        </Dialog>
      )}
    </>
  );
}
