"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { headingId } from "@/domain/content";
import { useWikiView } from "./WorkspaceMode";
type Preferences = { size: number; width: number; font: "serif" | "sans" };
const defaults: Preferences = { size: 21, width: 720, font: "serif" };
export function ReaderExperience({
  headings,
  category,
  words,
  canEdit,
}: {
  headings: string[];
  category?: { id: string; name: string };
  words: number;
  canEdit: boolean;
}) {
  const { working, setWorking } = useWikiView();
  const [panel, setPanel] = useState<"toc" | "settings" | null>(null),
    [progress, setProgress] = useState(0),
    [preferences, setPreferences] = useState(defaults);
  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("reader-preferences") || "null",
      );
      if (
        saved &&
        [18, 21, 24].includes(saved.size) &&
        [600, 720, 840].includes(saved.width) &&
        ["serif", "sans"].includes(saved.font)
      )
        setPreferences(saved);
    } catch {}
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--reading-size", preferences.size + "px");
    root.style.setProperty("--reading-width", preferences.width + "px");
    root.dataset.readingFont = preferences.font;
    localStorage.setItem("reader-preferences", JSON.stringify(preferences));
  }, [preferences]);
  useEffect(() => {
    let frame = 0;
    const calculate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const article = document.querySelector<HTMLElement>(".wiki-article");
        if (!article) return;
        const start = article.getBoundingClientRect().top + scrollY;
        const length = Math.max(1, article.offsetHeight - innerHeight * 0.7);
        setProgress(Math.max(0, Math.min(1, (scrollY - start + 120) / length)));
      });
    };
    window.addEventListener("scroll", calculate, { passive: true });
    window.addEventListener("resize", calculate);
    calculate();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", calculate);
      window.removeEventListener("resize", calculate);
    };
  }, []);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(null);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  if (working)
    return (
      <div className="reading-invitation">
        <span>Хотите остаться наедине с текстом?</span>
        <button onClick={() => setWorking(false)}>Погрузиться в чтение</button>
      </div>
    );
  return (
    <>
      <div className="reading-progress" aria-hidden="true">
        <div style={{ transform: `scaleX(${progress})` }} />
      </div>
      <div className="reader-dock" aria-label="Управление чтением">
        <Link
          className="reader-back"
          href={category ? "/categories/" + category.id : "/catalog"}
        >
          ← {category?.name || "Библиотека"}
        </Link>
        <div className="reader-dock-actions">
          <button
            aria-expanded={panel === "toc"}
            aria-controls="reader-toc"
            onClick={() => setPanel(panel === "toc" ? null : "toc")}
          >
            Оглавление
          </button>
          <button
            aria-label="Настроить чтение"
            aria-expanded={panel === "settings"}
            aria-controls="reader-settings"
            onClick={() => setPanel(panel === "settings" ? null : "settings")}
          >
            Аа
          </button>
          {canEdit && (
            <Link href="/admin/guide" aria-label="Руководство администратора">
              ?
            </Link>
          )}
          <button
            onClick={() => {
              setPanel(null);
              setWorking(true);
            }}
          >
            К обзору
          </button>
        </div>
        {panel === "toc" && (
          <nav
            id="reader-toc"
            className="reader-popover"
            aria-label="Оглавление для чтения"
          >
            <strong>В этой статье</strong>
            {headings.length ? (
              headings.map((h, i) => (
                <a
                  key={i}
                  href={"#" + headingId(h)}
                  onClick={() => setPanel(null)}
                >
                  {h}
                </a>
              ))
            ) : (
              <p>В статье пока нет подразделов.</p>
            )}
          </nav>
        )}
        {panel === "settings" && (
          <section
            id="reader-settings"
            className="reader-popover"
            aria-label="Настройки чтения"
          >
            <strong>Как вам удобнее читать?</strong>
            <fieldset>
              <legend>Размер текста</legend>
              {[18, 21, 24].map((size, i) => (
                <button
                  key={size}
                  aria-pressed={preferences.size === size}
                  onClick={() => setPreferences({ ...preferences, size })}
                >
                  {["Меньше", "Средний", "Крупнее"][i]}
                </button>
              ))}
            </fieldset>
            <fieldset>
              <legend>Ширина страницы</legend>
              {[600, 720, 840].map((width, i) => (
                <button
                  key={width}
                  aria-pressed={preferences.width === width}
                  onClick={() => setPreferences({ ...preferences, width })}
                >
                  {["Узкая", "Обычная", "Широкая"][i]}
                </button>
              ))}
            </fieldset>
            <fieldset>
              <legend>Шрифт</legend>
              <button
                aria-pressed={preferences.font === "serif"}
                onClick={() =>
                  setPreferences({ ...preferences, font: "serif" })
                }
              >
                Книжный
              </button>
              <button
                aria-pressed={preferences.font === "sans"}
                onClick={() => setPreferences({ ...preferences, font: "sans" })}
              >
                Простой
              </button>
            </fieldset>
            <button
              className="reader-reset"
              onClick={() => setPreferences(defaults)}
            >
              Вернуть исходный вид
            </button>
          </section>
        )}
      </div>
      <p className="reading-caption">
        FAENWALD WIKI <span>·</span> {Math.max(1, Math.ceil(words / 180))} мин.
        чтения
      </p>
    </>
  );
}
