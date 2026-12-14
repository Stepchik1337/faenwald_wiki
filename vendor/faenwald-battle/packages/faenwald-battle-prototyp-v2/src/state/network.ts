import type { Draft, Personal, encodeField } from "./muster";
import { field } from "./grid-state";
import { signal, computed } from "@preact/signals-react";
import { actor, type BattleCommand, type BattleState } from "./battle-engine";
type Side = "blue" | "red";
type Player = { name: string; online: boolean };
export type Snapshot = {
  room: string;
  v: 1;
  rules: 1 | 2;
  side: Side;
  owner: boolean;
  watch?: boolean;
  catalog?: { title: string; version: number };
  status: "waiting" | "deploying" | "active" | "closed";
  mode?: Pick<Personal, "field" | "gold">;
  draft?: Omit<Personal, "field" | "gold">;
  players: Partial<Record<Side, Player>>;
  state: BattleState;
  last?: BattleCommand;
  updated: number;
  error?: string;
};
type RequestBody =
  | { type: "history"; after: number; room: string }
  | { type: "watch"; room: string }
  | { type: "visibility"; room: string; enabled: boolean }
  | {
      type: "create";
      scenario: string;
      side: Side;
      gold?: number;
      map?: ReturnType<typeof encodeField>;
    }
  | ({ type: "draft"; room: string } & Draft)
  | { type: "list" | "lobby"; cursor?: number }
  | { type: "messages"; room: string }
  | { type: "chat"; room: string; text: string }
  | { type: "sync" | "join" | "close"; room: string }
  | { type: "command"; room: string; command: BattleCommand; op: string };
export const network =
  typeof location !== "undefined"
    ? new URLSearchParams(location.search).get("room")
    : null;
export const snapshot = signal<Snapshot | null>(null);
export const message = signal("");
export const connected = signal(false);
export const pending = signal(false);
export const allowed = computed(() => {
  if (!network) return true;
  const r = snapshot.value;
  return (
    !!r &&
    connected.value &&
    !pending.value &&
    r.status === "active" &&
    !r.state.system?.result &&
    r.state.units.find((u) => u.id === actor(r.state))?.side === r.side
  );
});
const endpoint = "/api/battle-room";
export async function request(body: RequestBody) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ v: 1, ...body }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok && !result.state)
    throw Error(result.error || "Ошибка подключения");
  return result;
}
export let send: (command: BattleCommand) => Promise<boolean> = async () =>
  false;
export let saveDraft: (draft: Draft) => Promise<void> = async () => {};
export function connect(room: string, apply: (s: Snapshot) => void) {
  let stopped = false,
    attempt = 0,
    timer: number,
    socket: WebSocket | undefined;
  function update(data: Snapshot) {
    if (stopped || data.room !== room) return;
    if (
      data.v !== 1 ||
      data.rules !== (data.state.system ? 2 : 1) ||
      (data.state.system &&
        ![2, 3].includes(data.state.system.edition.rules.algorithm))
    )
      throw Error("Обновите страницу");
    const prev = snapshot.value;
    if (
      prev &&
      (data.state.revision < prev.state.revision ||
        data.updated < prev.updated ||
        prev.status === "closed")
    )
      return;
    if (data.mode && !prev) field.value = data.mode.field;
    if (
      !data.draft &&
      (!prev || prev.draft || prev.state.revision !== data.state.revision)
    )
      apply(data);
    snapshot.value = data;
    if (data.status === "closed") socket?.close();
  }
  async function sync() {
    try {
      update(await request({ type: "sync", room }));
      return true;
    } catch (e) {
      message.value = String(e);
      connected.value = false;
      socket?.close();
      return false;
    }
  }
  function retry() {
    if (stopped || snapshot.value?.status === "closed") return;
    connected.value = false;
    if (attempt >= 6) {
      message.value = "Соединение потеряно · обновите страницу";
      return;
    }
    message.value = "Соединение потеряно · восстановление соединения";
    timer = window.setTimeout(open, Math.min(15000, 600 * 2 ** attempt++));
  }
  function open() {
    if (stopped) return;
    const url = new URL(endpoint, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("room", room);
    const ws = (socket = new WebSocket(url));
    ws.onopen = async () => {
      if ((await sync()) && ws.readyState === 1) {
        attempt = 0;
        connected.value = true;
        message.value = "";
      }
    };
    ws.onmessage = (e) => {
      if (socket !== ws) return;
      if (JSON.parse(e.data).type === "chat") {
        window.dispatchEvent(new Event("battle-chat"));
        return;
      }
      if (socket === ws) void sync();
    };
    ws.onclose = () => {
      if (socket === ws) {
        if (snapshot.value?.status !== "closed") retry();
      }
    };
  }
  saveDraft = async (draft) => {
    if (!connected.value || pending.value || stopped) return;
    pending.value = true;
    try {
      const data = await request({ type: "draft", room, ...draft });
      update(data);
      message.value = data.error || "";
    } catch (e) {
      await sync();
      message.value = String(e);
    } finally {
      pending.value = false;
    }
  };
  send = async (command) => {
    if (!allowed.value) return false;
    pending.value = true;
    try {
      const result = await request({
        type: "command",
        room,
        command,
        op: crypto.randomUUID(),
      });
      update(result);
      message.value = result.error || "";
      return (
        !stopped &&
        !result.error &&
        result.state.revision === command.revision + 1
      );
    } catch {
      message.value = "Проверяем состояние";
      await sync();
      message.value = "Проверьте позицию перед повтором";
      return false;
    } finally {
      pending.value = false;
    }
  };
  function resume() {
    if (!document.hidden && connected.value) void sync();
  }
  function offline() {
    connected.value = false;
    socket?.close();
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("offline", offline);
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("offline", offline);
  };
}
