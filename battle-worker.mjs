import {
  newMuster,
  fieldMuster,
  fromCatalog,
  revise,
  musterBattle,
} from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import {
  actor,
  applyCommand,
  initialBattle,
} from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import { configure } from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
import { standardBoard } from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/grid-state";
import { SCENARIOS } from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/scenario-state";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error, status = 400) => reply({ error }, status);
const keys = (obj, fields) =>
  obj &&
  typeof obj === "object" &&
  !Array.isArray(obj) &&
  Object.keys(obj).sort().join(" ") === fields;
function valid(c) {
  if (
    !keys(c, "action actorId battleId revision") ||
    !Number.isSafeInteger(c.revision) ||
    typeof c.actorId !== "string" ||
    !c.action
  )
    return false;
  const a = c.action;
  switch (a.type) {
    case "breakthrough":
    case "move":
      return keys(a, "key type") && typeof a.key === "string";
    case "rotate":
      return keys(a, "facing type") && Number.isInteger(a.facing);
    case "volley":
    case "attack":
      return keys(a, "targetId type") && typeof a.targetId === "string";
    default:
      return (
        keys(a, "type") &&
        [
          "pass",
          "opportunity",
          "accelerate",
          "endTurn",
          "agree",
          "retreat",
          "surrender",
          "dismount",
          "remount",
        ].includes(a.type)
      );
  }
}

export async function battleGateway(request, env, identity) {
  const url = new URL(request.url);
  const ws = request.headers.get("Upgrade")?.toLowerCase() === "websocket";
  if (
    request.headers.get("Origin") !== env.NEXTAUTH_URL ||
    request.method !== (ws ? "GET" : "POST")
  )
    return fail("Недопустимый источник", 403);
  const id = url.searchParams.get("room");
  if (ws && !uuid.test(id)) return fail("Неверная комната");
  let input = { type: "listen", room: id, v: 1 };
  if (!ws) {
    if (!request.body || Number(request.headers.get("Content-Length")) > 2048)
      return fail("Размер запроса", 413);
    const reader = request.body.getReader();
    let raw = "";
    const decoder = new TextDecoder();
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.length) > 2048) return fail("Размер запроса", 413);
      raw += decoder.decode(value, { stream: true });
    }
    try {
      input = JSON.parse(raw);
    } catch {
      return fail("Формат запроса");
    }
    if (
      input?.v !== 1 ||
      ![
        "create",
        "draft",
        "join",
        "sync",
        "command",
        "close",
        "list",
        "lobby",
        "chat",
        "messages",
        "history",
        "watch",
        "visibility",
      ].includes(input.type)
    )
      return fail("Версия протокола");
  }
  const auth = await identity(
    new Request(new URL("/api/battle-identity", url), {
      headers: { cookie: request.headers.get("cookie") || "" },
    }),
  );
  if (!auth.ok) return fail("Войдите в аккаунт", 401);
  const user = await auth.json();
  const stub = (name) => env.BATTLES.get(env.BATTLES.idFromName(name));
  const call = (name, data) =>
    stub(name).fetch("https://room/internal", {
      method: "POST",
      body: JSON.stringify({ input: data, user }),
    });
  const account = "account:" + user.id;
  if (input.type === "lobby") {
    if (
      !keys(input, "type v") &&
      (!keys(input, "cursor type v") ||
        !Number.isSafeInteger(input.cursor) ||
        input.cursor < 1)
    )
      return fail("Неверная страница");
    const { rooms, cursor } = await (
      await call(account, { type: "list", cursor: input.cursor })
    ).json();
    const summaries = [];
    let missing = 0;
    // Read only the account's bounded index. Never accept room IDs from this client.
    for (let i = 0; i < rooms.length; i += 4) {
      const batch = await Promise.allSettled(
        rooms.slice(i, i + 4).map(async (room) => {
          const res = await call(room, { type: "summary", room });
          if (!res.ok) throw Error("Unavailable");
          return res.json();
        }),
      );
      for (const item of batch) {
        if (item.status === "fulfilled") summaries.push(item.value);
        else missing++;
      }
    }
    return reply({
      rooms: summaries.sort(
        (a, b) => b.updated - a.updated || a.room.localeCompare(b.room),
      ),
      missing,
      cursor,
    });
  }
  if (input.type === "list") return call(account, { type: "list" });
  if (input.type === "create") {
    if (
      !(input.scenario === "catalog"
        ? keys(input, "gold item kind scenario side type v version") &&
          ["field", "scenario"].includes(input.kind) &&
          typeof input.item === "string" &&
          uuid.test(input.item) &&
          Number.isSafeInteger(input.version)
        : input.scenario === "muster"
          ? keys(input, "gold map scenario side type v") &&
            keys(input.map, "name terrain")
          : keys(input, "scenario side type v")) ||
      !["red", "blue"].includes(input.side) ||
      (!["catalog", "muster"].includes(input.scenario) &&
        !SCENARIOS.some((s) => s.id === input.scenario))
    )
      return fail("Проверьте сценарий и сторону");
    const quota = await call(account, { type: "reserve" });
    if (!quota.ok) return quota;
    const publication = await identity(
      new Request(new URL("/api/battle-rules", url)),
    );
    if (!publication.ok)
      return fail("Не удалось получить боевую конституцию", 503);
    input.edition = await publication.json();
    if (input.scenario === "catalog") {
      const endpoint = new URL("/api/battle-catalog", url);
      endpoint.search = new URLSearchParams({
        scope: "public",
        kind: input.kind,
        id: input.item,
      });
      const response = await identity(new Request(endpoint));
      if (!response.ok) return fail("Каталог недоступен", 503);
      const entry = (await response.json()).items[0];
      if (
        !entry?.live ||
        entry.id !== input.item ||
        entry.version !== input.version
      )
        return fail("Публикация изменилась. Обновите каталог", 409);
      const s = input.kind === "scenario" ? entry.payload : null;
      const e = input.edition;
      if (
        s &&
        (s.edition?.id !== e?.id ||
          s.edition?.hash !== e?.hash ||
          s.edition?.algorithm !== e?.rules.algorithm)
      )
        return fail(
          "Редакция устава изменилась. Нужна новая версия сценария",
          409,
        );
      const fixed = s && s.type !== "muster";
      if (fixed && input.gold !== 0)
        return fail("Состав сценария задан заранее");
      input.catalog = {
        id: entry.id,
        version: entry.version,
        title: entry.title,
        fieldId: s?.fieldId ?? entry.id,
        fieldVersion: s?.fieldVersion ?? entry.version,
        kind: input.kind,
      };
      input.field = s ? s.field : entry.payload;
      if (fixed)
        input.source = {
          id: entry.id,
          version: entry.version,
          name: s.name,
          fieldId: s.fieldId,
          fieldVersion: s.fieldVersion,
          units: s.units,
        };
    }
    input.room = crypto.randomUUID();
  }
  if (typeof input.room !== "string" || !uuid.test(input.room))
    return fail("Неверный код");
  if (ws)
    return stub(input.room).fetch("https://room/socket", {
      headers: {
        Upgrade: "websocket",
        "x-player": user.id,
        "x-watch": url.searchParams.get("watch") === "1" ? "1" : "0",
      },
    });
  if (
    input.type !== "create" &&
    !keys(
      input,
      input.type === "history"
        ? "after room type v"
        : input.type === "visibility"
          ? "enabled room type v"
          : input.type === "chat"
            ? "room text type v"
            : input.type === "draft"
              ? "army ready revision room type v"
              : input.type === "command"
                ? "command op room type v"
                : "room type v",
    )
  )
    return fail("Лишние поля");
  const response = await call(input.room, input);
  if (response.ok && ["join", "create"].includes(input.type))
    await call(account, { type: "remember", room: input.room });
  return response;
}

export class BattleRoomDO {
  constructor(ctx) {
    this.ctx = ctx;
    this.db = ctx.storage.kv;
    this.rates = new Map();
  }
  limited(key, max) {
    const now = Date.now();
    let bucket = this.rates.get(key);
    if (!bucket || now - bucket.start > 10000) {
      bucket = { start: now, count: 0 };
      this.rates.set(key, bucket);
    }
    return ++bucket.count > max;
  }
  notify(message, player) {
    for (const socket of player
      ? this.ctx.getWebSockets(player)
      : this.ctx.getWebSockets()) {
      try {
        if (socket.deserializeAttachment()?.observer) continue;
        socket.send(JSON.stringify({ v: 1, ...message }));
      } catch {
        socket.close(1011);
      }
    }
  }
  webSocketClose(ws) {
    ws.close();
    this.notify({ type: "presence" });
  }
  webSocketError(ws) {
    this.webSocketClose(ws);
  }
  webSocketMessage(ws) {
    ws.close(1008, "HTTP only");
  }
  async fetch(request) {
    if (request.headers.get("Upgrade") === "websocket") {
      const id = request.headers.get("x-player"),
        observer = request.headers.get("x-watch") === "1";
      const r = this.db.get("room");
      if (
        !r ||
        r.status === "closed" ||
        (observer
          ? !r.watch || r.status !== "active"
          : !Object.values(r.players).some((p) => p.id === id))
      )
        return fail("Нет доступа", 403);
      if (
        (observer && this.ctx.getWebSockets("observer").length >= 4) ||
        this.ctx.getWebSockets().length >= 8 ||
        this.limited("connect", 12)
      )
        return fail("Лимит подключений", 429);
      const [client, server] = Object.values(new WebSocketPair());
      if (observer) {
        this.ctx.acceptWebSocket(server, ["observer"]);
        server.serializeAttachment({ observer: true });
      } else this.ctx.acceptWebSocket(server, [id]);
      if (!observer) this.notify({ type: "presence" });
      return new Response(null, { status: 101, webSocket: client });
    }
    const { input, user } = await request.json();
    const result = this.ctx.storage.transactionSync(() =>
      this.process(input, user),
    );
    if (result.changed && !result.privateEdit) {
      for (const ws of this.ctx.getWebSockets("observer")) {
        try {
          if (!result.watch || result.status !== "active")
            ws.close(4003, "revoked");
          else ws.send("refresh");
        } catch {
          ws.close(1011);
        }
      }
    }
    if (result.posted) this.notify({ type: "chat" });
    if (result.changed)
      this.notify(
        { type: "changed", revision: result.state.revision },
        result.privateEdit ? user.id : undefined,
      );

    return reply(result, result.code || 200);
  }
  process(input, user) {
    const { type, room, op, command } = input;
    if (type === "reserve") {
      const times = (this.db.get("times") || []).filter(
        (t) => Date.now() - t < 86400000,
      );
      if (times.length >= 12)
        return { error: "Лимит 12 комнат в сутки", code: 429 };
      this.db.put("times", [...times, Date.now()]);
      return {};
    }
    if (type === "list" || type === "remember") {
      let count = this.db.get("archive-count");
      if (count === undefined) {
        count = 0;
        for (const old of [...(this.db.get("recent") || [])].reverse()) {
          this.db.put("archive:" + ++count, old);
          this.db.put("known:" + old, true);
        }
        this.db.put("archive-count", count);
      }
      if (type === "remember") {
        if (!this.db.get("known:" + room)) {
          this.db.put("archive:" + ++count, room);
          this.db.put("known:" + room, true);
          this.db.put("archive-count", count);
        }
        return {};
      }
      const start = Math.min(input.cursor ?? count, count);
      const rooms = [];
      for (let n = start; n > Math.max(0, start - 12); n--)
        rooms.push(this.db.get("archive:" + n));
      return { rooms, cursor: start > 12 ? start - 12 : null };
    }
    let r = this.db.get("room");
    let changed = false;
    if (type === "create" && !r) {
      r = {
        room,
        v: 1,
        rules: input.edition ? 2 : 1,
        owner: user.id,
        players: { [input.side]: user },
        status: "waiting",
        created: Date.now(),
        state: initialBattle(
          ["muster", "catalog"].includes(input.scenario)
            ? "line-clash"
            : input.scenario,
          crypto.randomUUID(),
        ),
      };
      if (input.catalog) r.catalog = input.catalog;
      if (input.source) {
        try {
          r.state = fromCatalog(input.source, input.field, input.edition, room);
          r.fixedField = input.field;
        } catch (e) {
          return { code: 400, error: e.message };
        }
      } else if (input.scenario === "muster" || input.catalog) {
        try {
          r.muster = input.catalog
            ? fieldMuster(input.gold, input.field, input.edition)
            : newMuster(input.gold, input.map, input.edition);
        } catch (e) {
          return { code: 400, error: e.message };
        }
        r.state.units = [];
        r.state.order = [];
        r.state.scenarioId = "muster";
        r.rules = 1;
      } else if (input.edition) configure(r.state, input.edition);
      changed = true;
    }
    if (!r) return { code: 404, error: "Комната не найдена" };
    let side = Object.keys(r.players).find((s) => r.players[s].id === user.id);
    if (!side && type === "join" && r.status === "waiting") {
      side = r.players.blue ? "red" : "blue";
      r.players[side] = user;
      r.status = r.muster ? "deploying" : "active";
      changed = true;
    }
    if (type === "watch") {
      if (!r.watch || r.status !== "active" || !r.state.units.length)
        return { code: 403, error: "Наблюдение недоступно" };
      const s = r.state;
      return {
        active: s.units.find((u) => u.id === actor(s))?.cell ?? null,
        round: s.round,
        revision: s.revision,
        field: r.fixedField ?? r.muster?.field ?? s.system?.field ?? null,
        units: s.units
          .filter((u) => s.system?.flags[u.id]?.status !== "dead")
          .map((u) => ({
            cell: u.cell,
            title: u.title,
            code: u.code,
            leader: s.system?.leaders.includes(u.id),
            rank: s.system?.ranks?.[u.id],
            flee: s.system?.flags[u.id]?.status === "flee",
            side: u.side,
            facing: u.facing,
            health: u.stats.health,
            morale: u.stats.morale,
          })),
        log: s.system?.log ?? this.db.get("watch-log") ?? [],
      };
    }
    if (type === "visibility") {
      if (
        !side ||
        user.id !== r.owner ||
        typeof input.enabled !== "boolean" ||
        r.status !== "active"
      )
        return {
          code: 403,
          error: "Изменять доступ может создатель активной комнаты",
        };
      r.watch = input.enabled;
      changed = true;
    }
    if (!side)
      return { code: 403, error: "Свободного места нет или доступ закрыт" };
    if (type === "chat" || type === "messages") {
      const messages = this.db.get("chat") || [];
      if (type === "messages") return { messages };
      if (r.status === "closed") return { code: 409, error: "Комната закрыта" };
      if (
        typeof input.text !== "string" ||
        !input.text.trim() ||
        input.text.length > 300
      )
        return { code: 400, error: "Введите от 1 до 300 символов" };
      const now = Date.now();
      if (
        messages.filter((m) => m.side === side && now - m.at < 10000).length >=
        5
      )
        return { code: 429, error: "Подождите перед отправкой" };
      messages.push({
        id: crypto.randomUUID(),
        side,
        name: user.name,
        text: input.text.trim(),
        at: now,
      });
      this.db.put("chat", messages.slice(-60));
      return { posted: true, messages: messages.slice(-60) };
    }
    if (type === "summary") {
      const acting = r.state.units.find((u) => u.id === actor(r.state))?.side;
      return {
        room,
        side,
        status: r.status,
        updated: r.updated,
        scenario: r.state.scenarioId,
        gold: r.muster?.gold,
        catalog: r.catalog,
        mapName:
          r.fixedField?.name ??
          r.muster?.field.name ??
          r.state.system?.field.name,
        finished: !!r.state.system?.result,
        needsDeployment: !!(
          r.muster &&
          !r.muster.teams[side].ready &&
          ["waiting", "deploying"].includes(r.status)
        ),
        opponent: r.players[side === "blue" ? "red" : "blue"]?.name ?? null,
        round: r.state.units.length ? r.state.round : 0,
        turn:
          !r.state.system?.result && r.status === "active" && acting === side,
        interrupt: r.state.opportunities.length > 0,
      };
    }
    if (type === "history") {
      if (r.status !== "closed" && !r.state.system?.result)
        return { code: 403, error: "Бой продолжается" };
      if (!r.recorded) return { limited: true };
      const after = input.after,
        total = r.state.revision;
      if (!Number.isSafeInteger(after) || after < 0 || after > total)
        return { code: 400, error: "Неверная позиция" };
      if (this.limited("archive:" + side, 110))
        return { code: 429, error: "Повторите через 10 секунд" };
      const commands = [];
      for (let i = after + 1; i <= Math.min(after + 100, total); i++) {
        const op = this.db.get("rev:" + i);
        const row = op && this.db.get("op:" + op);
        if (!row || row.command.revision !== i - 1)
          return { code: 409, error: "Журнал неполон" };
        commands.push(row.command);
      }
      return {
        start: after === 0 ? this.db.get("start") : undefined,
        commands,
        total,
      };
    }
    if (type !== "sync" && this.limited(side, 35))
      return { code: 429, error: "Слишком частые запросы" };
    let error,
      privateEdit = false;
    if (type === "draft") {
      if (!r.muster || !["waiting", "deploying"].includes(r.status))
        return { code: 409, error: "Расстановка закрыта" };
      const m = r.muster,
        old = m.teams[side];
      try {
        revise(m, side, input);
        privateEdit = old.ready === input.ready;
        if (m.teams.red.ready && m.teams.blue.ready) {
          r.state = musterBattle(m, r.state.battleId);
          r.rules = r.state.system ? 2 : 1;
          r.status = "active";
        }
        changed = true;
      } catch (e) {
        m.teams[side] = old;
        error = e.message;
      }
    }
    if (type === "close" && r.owner === user.id) {
      r.status = "closed";
      changed = true;
    } else if (type === "close")
      return { code: 403, error: "Закрыть может создатель" };
    if (type === "command") {
      const state = r.state;
      if (typeof op !== "string" || !uuid.test(op) || !valid(command))
        error = "Некорректная команда";
      else {
        const previous = this.db.get("op:" + op);
        if (previous) {
          if (
            previous.side !== side ||
            JSON.stringify(previous.command) !== JSON.stringify(command)
          )
            error = "Конфликт операции";
        } else if (
          r.status !== "active" ||
          state.units.find((u) => u.id === actor(state)).side !== side
        )
          error = "Сейчас нельзя отдать приказ";
        else if (state.revision >= 10000) error = "Достигнут лимит журнала";
        else {
          const extra = (r.fixedField ?? r.muster?.field)?.extra;
          const next = applyCommand(
            state,
            command,
            extra?.length
              ? new Set([...standardBoard, ...extra])
              : standardBoard,
          );
          if (next === state)
            error = "Позиция изменилась или действие недоступно";
          else {
            this.db.put("op:" + op, { command, side });
            this.db.put("rev:" + next.revision, op);
            r.state = next;
            r.last = command;
            if (!next.system) {
              const labels = {
                endTurn: "Конец хода",
                rotate: "Поворот",
                move: "Движение",
                attack: "Атака",
                opportunity: "Оппортун",
                pass: "Пропуск",
                accelerate: "Ускорение",
              };
              const who = state.units.find(
                (u) => u.id === command.actorId,
              )?.title;
              this.db.put("watch-log", [
                "№ " +
                  next.revision +
                  " · " +
                  who +
                  " · " +
                  (labels[command.action.type] ?? "Приказ"),
                ...(this.db.get("watch-log") ?? []).slice(0, 19),
              ]);
            }
            changed = true;
          }
        }
      }
    }
    if (changed) {
      if (
        (type === "join" || type === "draft") &&
        r.status === "active" &&
        !r.recorded &&
        r.state.revision === 0
      ) {
        this.db.put("start", r.state);
        r.recorded = true;
      }

      r.updated = Math.max(Date.now(), (r.updated || 0) + 1);
      this.db.put("room", r);
    }
    const players = Object.fromEntries(
      Object.entries(r.players).map(([key, p]) => [
        key,
        {
          name: p.name,
          online: this.ctx
            .getWebSockets(p.id)
            .some((ws) => ws.readyState === 1),
        },
      ]),
    );
    return {
      v: r.v,
      rules: r.rules,
      room,
      side,
      players,
      owner: r.owner === user.id,
      watch: !!r.watch,
      status: r.status,
      state: r.state,
      privateEdit,
      catalog: r.catalog,
      mode: r.muster
        ? { gold: r.muster.gold, field: r.muster.field }
        : r.fixedField
          ? { gold: 0, field: r.fixedField }
          : undefined,
      draft:
        r.muster && r.status !== "active" && !r.state.units.length
          ? {
              ...r.muster.teams[side],
              edition: r.muster.edition,
              opponentReady:
                r.muster.teams[side === "blue" ? "red" : "blue"].ready,
            }
          : undefined,
      last: r.last,
      updated: r.updated,
      changed,
      op,
      error,
      code: error ? 409 : 200,
    };
  }
}
