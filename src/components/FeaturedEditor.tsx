"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { WorkspaceIcon } from "./ui/WorkspaceIcon";

type Option = { id: string; title: string; space: string };
export function FeaturedEditor({
  options,
  pinned,
  version,
}: {
  options: Option[];
  pinned: string[];
  version: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [ids, setIds] = useState(pinned);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const normalize = (text: string) =>
    text.trim().toLowerCase().replaceAll("ё", "е");
  const results = options.filter(
    (a) =>
      !ids.includes(a.id) &&
      normalize(a.title + " " + a.id + " " + a.space).includes(normalize(q)),
  );
  function move(i: number, by: number) {
    const next = [...ids];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setIds(next);
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/featured", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, version }),
      });
      if (!response.ok) {
        setError((await response.json()).error);
        return;
      }
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("Не удалось сохранить подборку. Проверьте соединение.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="featured-trigger"
        onClick={() => {
          setIds(pinned);
          setQ("");
          setError("");
          dialog.current?.showModal();
        }}
      >
        <WorkspaceIcon name="pin" />
        Выбрать статьи
      </button>
      <dialog
        className="featured-editor"
        ref={dialog}
        aria-labelledby="featured-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <fieldset disabled={busy}>
          <h2 id="featured-title">Статьи на главной</h2>
          <p>
            Закрепите до трёх статей. Свободные места заполняются по алфавиту.
          </p>
          <ol>
            {[0, 1, 2].map((i) => {
              const item = options.find((a) => a.id === ids[i]);
              return (
                <li key={i}>
                  <b>0{i + 1}</b>
                  <span>{item?.title ?? "Автоматически"}</span>
                  {item && (
                    <>
                      <button
                        aria-label={"Выше · " + item.title}
                        disabled={!i}
                        onClick={() => move(i, -1)}
                      >
                        <WorkspaceIcon name="up" />
                      </button>
                      <button
                        aria-label={"Ниже · " + item.title}
                        disabled={i === ids.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <WorkspaceIcon name="down" />
                      </button>
                      <button
                        aria-label={"Открепить · " + item.title}
                        onClick={() =>
                          setIds(ids.filter((id) => id !== item.id))
                        }
                      >
                        <WorkspaceIcon name="close" />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ol>
          {ids.length < 3 ? (
            <>
              <input
                aria-label="Поиск доступных статей"
                placeholder="Название статьи, раздел или ID"
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <div className="featured-options">
                {results.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      setIds([...ids, a.id]);
                      setQ("");
                    }}
                  >
                    <WorkspaceIcon name="plus" />
                    <span>
                      {a.title}
                      <small>
                        {a.space} · {a.id}
                      </small>
                    </span>
                  </button>
                ))}
                {!results.length && <p>Нет подходящих статей.</p>}
              </div>
            </>
          ) : (
            <p>Чтобы заменить статью, сначала открепите её.</p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="featured-actions">
            <button disabled={!ids.length} onClick={() => setIds([])}>
              Снять все
            </button>
            <button onClick={() => dialog.current?.close()}>Отмена</button>
            <button className="primary" onClick={save}>
              <WorkspaceIcon name="save" />
              {busy ? "Сохранение…" : "Сохранить"}
            </button>
          </div>
        </fieldset>
      </dialog>
    </>
  );
}
