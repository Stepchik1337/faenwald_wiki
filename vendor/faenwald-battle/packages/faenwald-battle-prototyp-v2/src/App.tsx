import { ComputerSetup, ComputerTurn } from "./Computer";
import { computer } from "./state/battle-state";
import { ConstitutionLog } from "./ConstitutionLog";
import { fresh, view } from "./state/battle-state";
import { useEffect } from "react";
import { network } from "./state/network";
import { Online } from "./Online";
import { Training } from "./Training";
import { useState } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import { PAGES, pageFor } from "./pages/pages";
import { hrefFor, route } from "./router/route-state";
import { Guide } from "./Guide";
import styles from "./app.module.css";

function App() {
  // `useSignals` subscribes this component to every signal read below. The
  // repo has no Babel step, so the auto-tracking transform is unavailable and
  // each component that reads `.value` opts in by hand.
  useSignals();

  const [epoch, reset] = useState(0);
  const [ready, start] = useState("");
  useEffect(() => {
    if (network) return;
    const preview = new URLSearchParams(location.search).has("draft");
    Promise.resolve()
      .then(() =>
        fresh(
          view.value.scenarioId,
          [],
          preview
            ? {
                id: 0,
                hash: "draft",
                rules: JSON.parse(sessionStorage.getItem("fw-draft") || "null"),
              }
            : undefined,
        ),
      )
      .then(() => start("ok"))
      .catch((e) => start(String(e)));
  }, []);
  if (!network && ready !== "ok") return <p>{ready || "Загрузка устава…"}</p>;
  if (network) return <Online />;
  const page = pageFor(route.value);
  const Current = page.Component;

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <h1 className={styles.title}>Тактика</h1>
        <nav className={styles.nav}>
          <a className={styles.tab} href="/battle/rules" target="_parent">
            Устав
          </a>
          <a className={styles.tab} href="#/guide">
            Руководство
          </a>
          <a className={styles.tab} href="#/computer">
            Против ИИ
          </a>
          {PAGES.map((entry) => (
            <a
              className={
                entry.id === route.value
                  ? `${styles.tab} ${styles.tabActive}`
                  : styles.tab
              }
              href={hrefFor(entry.id)}
              key={entry.id}
            >
              {entry.title}
            </a>
          ))}
          {page.id === "active-battle" && (
            <>
              <ConstitutionLog />
              <Training onRestore={() => reset((x) => x + 1)} />
            </>
          )}
        </nav>
      </header>

      {page.id === "active-battle" && computer.value && (
        <ComputerTurn key={view.value.battleId} config={computer.value} />
      )}
      <main className={styles.main}>
        {route.value === "computer" ? (
          <ComputerSetup />
        ) : route.value === "guide" || !route.value ? (
          <Guide />
        ) : (
          <Current key={epoch} />
        )}
      </main>
    </div>
  );
}

export { App };
