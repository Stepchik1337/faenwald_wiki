import { Replay } from "./Replay";
import { timeline } from "./state/timeline";
import { field } from "./state/grid-state";
import { useEffect, useRef, useState } from "react";
import { saveTraining, restoreTraining } from "./state/battle-state";
import { decodeBattle, MAX_BYTES } from "./state/battle-save";
import { SCENARIOS } from "./state/scenario-state";
import styles from "./app.module.css";

const slot = "faenwald.training.v1";

export function Training({ onRestore }: { onRestore: () => void }) {
  const [data, review] = useState<ReturnType<typeof timeline>>();
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState("");
  useEffect(() => {
    if (new URLSearchParams(location.search).has("training")) {
      dialog.current?.showModal();
      run(() => preview(localStorage.getItem(slot)));
    }
  }, []);
  function run(fn: () => string) {
    setPending("");
    try {
      setMessage(fn());
    } catch (e) {
      setMessage(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : "Браузер ограничил доступ. Попробуйте экспорт в JSON.",
      );
    }
  }
  function preview(json: string | null) {
    if (!json) return "В этом браузере нет сохранения.";
    const { state } = decodeBattle(json);
    setPending(json);
    return (
      (state.origin?.name ??
        (state.scenarioId === "muster" ? "Сбор войска" : undefined) ??
        SCENARIOS.find((s) => s.id === state.scenarioId)!.name) +
      " · раунд " +
      state.round +
      " · команд " +
      state.revision +
      ". Заменить текущую тренировку?"
    );
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([saveTraining()], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "faenwald-" + Date.now() + ".json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "JSON подготовлен для скачивания.";
  }
  return (
    <>
      <button
        className={styles.tab}
        onClick={() => {
          setMessage("");
          setPending("");
          dialog.current?.showModal();
        }}
      >
        Сохранения
      </button>
      <dialog className={styles.training} ref={dialog} aria-label="Тренировка">
        <h2>Тренировка</h2>
        <p>
          Один слот в этом браузере. Новая запись заменит предыдущую. Для
          отдельной копии скачайте JSON.
        </p>
        <div>
          <button
            onClick={() =>
              run(() => {
                localStorage.setItem(slot, saveTraining());
                return "Тренировка сохранена в браузере.";
              })
            }
          >
            Сохранить
          </button>
          <button
            onClick={() => run(() => preview(localStorage.getItem(slot)))}
          >
            Загрузить
          </button>
          <button
            onClick={() =>
              run(() => {
                const history = timeline(
                  saveTraining(),
                  structuredClone(field.value),
                );
                dialog.current?.close();
                review(history);
                return "";
              })
            }
          >
            Хроника и отчёт
          </button>
          <button onClick={() => run(download)}>Экспорт JSON</button>
          <button onClick={() => file.current?.click()}>Импорт JSON</button>
        </div>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!f) return;
            setPending("");
            if (f.size > MAX_BYTES) {
              setMessage("Файл больше 2 МиБ");
              return;
            }
            try {
              const json = await f.text();
              run(() => preview(json));
            } catch {
              setMessage("Не удалось прочитать файл.");
            }
          }}
        />
        <p role="status">{message}</p>
        <div>
          {pending && (
            <button
              onClick={() =>
                run(() => {
                  restoreTraining(pending);
                  dialog.current?.close();
                  onRestore();
                  return "";
                })
              }
            >
              Восстановить
            </button>
          )}
          <button onClick={() => dialog.current?.close()}>Закрыть</button>
        </div>
      </dialog>
      {data && <Replay data={data} close={() => review(undefined)} />}
    </>
  );
}
