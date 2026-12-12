"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { guideTopics } from "@/domain/guide";
import { Markdown } from "./Markdown";
export function AdminGuide({
  firstCategory,
  isAdministrator,
}: {
  firstCategory?: { id: string; name: string };
  isAdministrator: boolean;
}) {
  const [selected, setSelected] = useState(guideTopics[0].id),
    [query, setQuery] = useState(""),
    [completed, setCompleted] = useState<string[]>([]),
    [sandbox, setSandbox] = useState(
      guideTopics.find((t) => t.id === "writing")!.example!,
    ),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("guide-completed") || "[]");
      if (Array.isArray(saved))
        setCompleted(
          saved.filter((id) => guideTopics.some((t) => t.id === id)),
        );
    } catch {}
    function readChapter() {
      const hash = location.hash.slice(1);
      if (guideTopics.some((t) => t.id === hash)) setSelected(hash);
    }
    readChapter();
    window.addEventListener("hashchange", readChapter);
    return () => window.removeEventListener("hashchange", readChapter);
  }, []);
  const visible = guideTopics.filter((t) =>
    (t.title + " " + t.intro + " " + t.steps.join(" "))
      .toLocaleLowerCase("ru")
      .includes(query.toLocaleLowerCase("ru")),
  );
  const topic = guideTopics.find((t) => t.id === selected)!;
  const index = guideTopics.indexOf(topic);
  function select(id: string) {
    setSelected(id);
    history.replaceState(null, "", "#" + id);
    setCopied(false);
  }
  function complete() {
    const next = [...new Set([...completed, topic.id])];
    setCompleted(next);
    localStorage.setItem("guide-completed", JSON.stringify(next));
    const nextTopic = guideTopics[index + 1];
    if (nextTopic) select(nextTopic.id);
  }
  return (
    <div className="guide-layout">
      <aside className="guide-nav">
        <label>
          Найти в руководстве
          <input
            placeholder="Например: черновик, теги, ссылки"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p className="guide-progress">
          Изучено {completed.length} из {guideTopics.length}
        </p>
        <progress
          value={completed.length}
          max={guideTopics.length}
          aria-label="Прогресс знакомства с вики"
        />
        {visible.map((t, i) => (
          <button
            key={t.id}
            aria-current={selected === t.id ? "step" : undefined}
            onClick={() => select(t.id)}
          >
            <span>
              {completed.includes(t.id)
                ? "✓"
                : String(guideTopics.indexOf(t) + 1).padStart(2, "0")}
            </span>
            {t.title}
          </button>
        ))}
        {!visible.length && (
          <p>По этой фразе ничего нет. Попробуйте другое слово.</p>
        )}
      </aside>
      <section className="guide-topic" aria-live="polite">
        <p className="eyebrow">
          РУКОВОДСТВО · {index + 1} / {guideTopics.length}
        </p>
        <h2>{topic.title}</h2>
        <p className="guide-intro">{topic.intro}</p>
        <ol className="guide-steps">
          {topic.steps.map((step, i) => (
            <li key={i}>
              <span>{i + 1}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
        <aside className="guide-tip">
          <strong>На практике</strong>
          <p>{topic.tip}</p>
        </aside>
        {topic.action &&
          (!topic.action.href.includes("taxonomy") || isAdministrator) && (
            <Link className="button" href={topic.action.href}>
              {topic.action.label} →
            </Link>
          )}
        {topic.id === "start" && firstCategory && (
          <Link
            className="button primary"
            href={"/categories/" + firstCategory.id}
          >
            Попробовать в разделе «{firstCategory.name}»
          </Link>
        )}
        {topic.example && topic.id !== "writing" && (
          <div className="guide-example">
            <strong>Пример</strong>
            <pre>{topic.example}</pre>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(topic.example!);
                setCopied(true);
              }}
            >
              {copied ? "Скопировано" : "Скопировать пример"}
            </button>
          </div>
        )}
        {topic.id === "writing" && (
          <section className="guide-sandbox">
            <h3>Попробуйте сами</h3>
            <p>
              Это учебная песочница. Текст никуда не отправляется и не
              становится статьёй.
            </p>
            <div className="editor-grid">
              <label>
                Учебный текст
                <textarea
                  aria-label="Учебный текст"
                  value={sandbox}
                  onChange={(e) => setSandbox(e.target.value)}
                  maxLength={10000}
                />
              </label>
              <div className="guide-live-preview">
                <Markdown source={sandbox} />
              </div>
            </div>
            <button onClick={() => setSandbox(topic.example!)}>
              Вернуть учебный пример
            </button>
          </section>
        )}
        {topic.id === "links" && (
          <div className="guide-link-demo">
            <Markdown
              source="Наведите на [[FW-ART-000000|учебную ссылку]] или выделите её клавиатурой."
              targets={[
                {
                  id: "FW-ART-000000",
                  title: "Учебная статья",
                  description:
                    "Демонстрация предпросмотра. Это не канонический материал мира.",
                  url: "#links",
                },
              ]}
            />
          </div>
        )}
        <div className="guide-next">
          <button
            disabled={index === 0}
            onClick={() => select(guideTopics[index - 1].id)}
          >
            ← Предыдущая тема
          </button>
          <button className="primary" onClick={complete}>
            {index === guideTopics.length - 1
              ? "Завершить знакомство"
              : "Понятно, дальше →"}
          </button>
        </div>
        <details className="guide-faq">
          <summary>
            Почему я не вижу кнопку создания или редактирования?
          </summary>
          <p>
            Проверьте вход в аккаунт. У обычного читателя нет редакторских
            действий. Редактор не получает доступ к статьям уровня «Только
            администратор». Если сессия истекла, войдите снова. Настройка
            категорий доступна только администратору.
          </p>
        </details>
      </section>
    </div>
  );
}
