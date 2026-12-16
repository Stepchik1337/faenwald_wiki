"use client";
import { ReformModifierFields } from "@/components/effects/TimingFields";
import type { ReformEffectOptions } from "@/domain/game-effects";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { gameRequest } from "@/components/GameForms";
import { ReformEvaluation } from "@/components/reforms/Evaluation";
import type { Criteria, Evaluation, Metric } from "@/domain/reforms";
import { DocumentEditor } from "./DocumentEditor";

export function OfficeActions({
  state,
  id,
  version,
  status,
  visibility,
  draft,
  latest,
  candidates,
  assignee,
  review,
  assign,
  save,
  publish,
  correct,
  changeVisibility,
  withdraw,
  reformSetup,
  canConfigureModifier,
  canCorrectModifier,
}: {
  state: string;
  id: string;
  version: number;
  status: string;
  visibility: string;
  draft?: string;
  latest?: string;
  candidates?: { id: string; name: string }[];
  assignee?: string | null;
  review?: boolean;
  assign?: boolean;
  save?: boolean;
  publish?: boolean;
  correct?: boolean;
  changeVisibility?: boolean;
  withdraw?: boolean;
  canConfigureModifier?: boolean;
  canCorrectModifier?: boolean;
  reformSetup?: { metrics: Metric[]; criteria: Criteria | null } | null;
}) {
  const router = useRouter();
  const [text, setText] = useState(
    draft || (status === "RESOLVED" ? (latest ?? "") : ""),
  );
  const [evaluation, setEvaluation] = useState<Evaluation | null>();
  const [modifier, setModifier] = useState<ReformEffectOptions | null>();
  const [effectCorrectionReason, setEffectCorrectionReason] = useState("");
  const settingsChanged =
    evaluation?.outcome === "GRANTED" &&
    (reformSetup?.criteria?.version !== evaluation.criteriaVersion ||
      reformSetup?.metrics.find((item) => item.id === evaluation.metricId)
        ?.version !== evaluation.metricVersion);
  const [reason, setReason] = useState("");
  const [staff, setStaff] = useState(assignee ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const expected = useRef(version);
  async function send(
    action: string,
    extra: object = {},
    confirmation?: string,
  ) {
    if (pending.current || (confirmation && !window.confirm(confirmation)))
      return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await gameRequest(
        `/api/states/${state}/orders/${id}`,
        "POST",
        { action, version: expected.current, ...extra },
      );
      expected.current = result.version;
      setMessage(
        action === "draft" ? "Черновик сохранён." : "Действие выполнено.",
      );
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage(
        error instanceof Error
          ? error.message
          : "Сервер не подтвердил действие.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const editing =
    (status === "REVIEW" && (save || publish)) ||
    (status === "RESOLVED" && correct);
  return (
    <section className="order-actions">
      <fieldset disabled={busy}>
        {(status === "SUBMITTED" || (withdraw && status === "REVIEW")) && (
          <div className="game-actions">
            {withdraw && (
              <button
                type="button"
                onClick={() =>
                  void send(
                    "withdraw",
                    {},
                    "Отозвать приказ? После отзыва вердер не сможет опубликовать вердикт.",
                  )
                }
              >
                Отозвать приказ
              </button>
            )}
            {review && (
              <button
                type="button"
                className="button"
                onClick={() => void send("review")}
              >
                Взять на рассмотрение
              </button>
            )}
          </div>
        )}
        {assign && ["REVIEW", "SUBMITTED"].includes(status) && (
          <div className="order-action-row">
            <label>
              Ответственный сотрудник
              <select value={staff} onChange={(e) => setStaff(e.target.value)}>
                <option value="">Выберите сотрудника</option>
                {candidates?.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!staff}
              onClick={() => void send("assign", { assignee: staff })}
            >
              Назначить
            </button>
          </div>
        )}
        {editing && (
          <>
            {reformSetup && (
              <ReformEvaluation
                setup={reformSetup}
                correction={status === "RESOLVED"}
                reconfirm={Boolean(settingsChanged)}
                onChange={(next) => {
                  if (next?.outcome !== "GRANTED") setModifier(undefined);
                  setEvaluation(next);
                }}
              />
            )}
            {canConfigureModifier && evaluation?.outcome === "GRANTED" && (
              <ReformModifierFields onChange={setModifier} />
            )}
            {canCorrectModifier && status === "RESOLVED" && evaluation && (
              <label>
                Основание исправления модификатора
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={effectCorrectionReason}
                  onChange={(event) =>
                    setEffectCorrectionReason(event.target.value)
                  }
                />
              </label>
            )}
            <DocumentEditor
              value={text}
              change={setText}
              label={
                status === "RESOLVED"
                  ? "Исправление вердикта"
                  : "Текст вердикта"
              }
            />
            <div className="game-actions">
              {status === "REVIEW" && save && (
                <button
                  type="button"
                  onClick={() => void send("draft", { body: text })}
                >
                  Сохранить черновик вердикта
                </button>
              )}
              {status === "REVIEW" && publish && (
                <button
                  type="button"
                  className="button"
                  disabled={
                    !text.trim() ||
                    evaluation === null ||
                    settingsChanged ||
                    (evaluation?.outcome === "GRANTED" && modifier === null)
                  }
                  onClick={() =>
                    void send(
                      "publish",
                      {
                        body: text,
                        confirmed: true,
                        evaluation,
                        modifier:
                          evaluation?.outcome === "GRANTED"
                            ? (modifier ?? undefined)
                            : undefined,
                        effectCorrectionReason:
                          effectCorrectionReason.trim() || undefined,
                      },
                      "Опубликовать вердикт для пользователей с доступом к приказу?",
                    )
                  }
                >
                  Опубликовать вердикт
                </button>
              )}
              {status === "RESOLVED" && correct && (
                <button
                  type="button"
                  className="button"
                  disabled={
                    !text.trim() ||
                    evaluation === null ||
                    settingsChanged ||
                    (evaluation?.outcome === "GRANTED" && modifier === null)
                  }
                  onClick={() =>
                    void send(
                      "correct",
                      {
                        body: text,
                        confirmed: true,
                        evaluation,
                        modifier:
                          evaluation?.outcome === "GRANTED"
                            ? (modifier ?? undefined)
                            : undefined,
                        effectCorrectionReason:
                          effectCorrectionReason.trim() || undefined,
                      },
                      "Опубликовать исправление с сохранением прежнего вердикта?",
                    )
                  }
                >
                  Опубликовать исправление
                </button>
              )}
            </div>
          </>
        )}
        {status === "REVIEW" && review && (
          <div className="order-return">
            <label>
              Причина возврата
              <textarea
                rows={3}
                maxLength={2000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              type="button"
              disabled={!reason.trim()}
              onClick={() =>
                void send("return", { reason }, "Вернуть приказ на доработку?")
              }
            >
              Вернуть на доработку
            </button>
          </div>
        )}
        {status === "RESOLVED" && changeVisibility && (
          <button
            type="button"
            onClick={() =>
              void send(
                "visibility",
                {
                  visibility: visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC",
                  confirmed: true,
                },
                visibility === "PUBLIC"
                  ? "Ограничить доступ к документам?"
                  : "Открыть текст приказа и действующий вердикт всем посетителям?",
              )
            }
          >
            {visibility === "PUBLIC"
              ? "Закрыть публичный доступ"
              : "Открыть публичный доступ"}
          </button>
        )}
      </fieldset>
      {busy && <p role="status">Выполняем действие…</p>}
      {failed && message.includes("Настройки реформ изменились") && (
        <button type="button" onClick={() => router.refresh()}>
          Обновить настройки расчёта
        </button>
      )}
      {message && (
        <p
          role={failed ? "alert" : "status"}
          className={failed ? "error" : undefined}
        >
          {message}
        </p>
      )}
    </section>
  );
}
