"use client";
import { ActionIcon } from "@/components/ui/WorkspaceIcon";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

type FieldErrors = Record<string, string>;
class GameRequestError extends Error {
  constructor(
    message: string,
    readonly fields?: FieldErrors,
  ) {
    super(message);
  }
}
const noSubscription = () => () => {};

export async function gameRequest(
  url: string,
  method: "POST" | "PATCH" | "PUT",
  data: unknown,
) {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error(
      "Связь с сервером прервалась. Проверьте последнее сохранение перед повтором.",
    );
  }
  const result = await response.json().catch(() => undefined);
  if (!response.ok || result === undefined)
    throw new GameRequestError(
      typeof result?.error === "string"
        ? result.error
        : "Сервер не подтвердил операцию. Проверьте последнее сохранение.",
      result?.fields,
    );
  return result;
}

export function GameForm({
  url,
  method = "POST",
  data,
  label,
  icon = "save",
  children,
  redirect,
  confirmMessage,
  validate,
  warnDirty = false,
}: {
  url: string;
  method?: "POST" | "PATCH";
  label: string;
  icon?: React.ComponentProps<typeof ActionIcon>["name"];
  children?: ReactNode | ((errors: FieldErrors) => ReactNode);
  data: (fields: Record<string, FormDataEntryValue>) => unknown;
  redirect?: (result: { id: string }) => string;
  confirmMessage?: string;
  validate?: (input: unknown) => FieldErrors;
  warnDirty?: boolean;
}) {
  const router = useRouter();
  const submitting = useRef(false);
  const completed = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const initial = useRef("");
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (form.current)
      initial.current = JSON.stringify(Array.from(new FormData(form.current)));
  }, []);
  useEffect(() => {
    if (!warnDirty || !dirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      if (!completed.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const click = (event: MouseEvent) => {
      if (
        completed.current ||
        event.defaultPrevented ||
        event.button ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target ||
        link.hasAttribute("download")
      )
        return;
      const target = new URL(link.href);
      if (
        target.origin === location.origin &&
        target.pathname === location.pathname &&
        target.search === location.search
      )
        return;
      if (
        !window.confirm("Покинуть страницу и потерять несохранённые данные?")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [warnDirty, dirty]);

  function showErrors(errors: FieldErrors) {
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    if (first)
      form.current
        ?.querySelector<HTMLElement>(`[name="${CSS.escape(first)}"]`)
        ?.focus();
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submitting.current ||
      completed.current ||
      (confirmMessage && !window.confirm(confirmMessage))
    )
      return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const payload = data(fields);
    const errors = validate?.(payload) ?? {};
    if (Object.keys(errors).length) {
      showErrors(errors);
      return;
    }
    setFieldErrors({});
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await gameRequest(url, method, payload);
      setFailed(false);
      if (redirect) {
        completed.current = true;
        setDirty(false);
        router.push(redirect(result));
      } else setMessage("Изменения сохранены.");
      router.refresh();
    } catch (error) {
      setFailed(true);
      if (error instanceof GameRequestError && error.fields)
        showErrors(error.fields);
      setMessage(
        error instanceof Error ? error.message : "Операция не выполнена.",
      );
    } finally {
      submitting.current = false;
      if (!completed.current) setBusy(false);
    }
  }
  return (
    <form
      ref={form}
      method="post"
      className="game-form"
      onSubmit={submit}
      onChange={(event) => {
        if (warnDirty)
          setDirty(
            JSON.stringify(Array.from(new FormData(event.currentTarget))) !==
              initial.current,
          );
        const field =
          event.target instanceof Element
            ? event.target.getAttribute("name")
            : null;
        if (field && fieldErrors[field])
          setFieldErrors(({ [field]: _prior, ...remaining }) => remaining);
      }}
    >
      {typeof children === "function" ? children(fieldErrors) : children}
      <button
        className={warnDirty ? "button primary" : "button"}
        type="submit"
        disabled={busy || !hydrated}
      >
        <ActionIcon name={icon} />
        {busy ? "Сохранение…" : label}
      </button>
      {message && (
        <small
          className={failed ? "error" : undefined}
          role={failed ? "alert" : "status"}
        >
          {message}
        </small>
      )}
    </form>
  );
}
