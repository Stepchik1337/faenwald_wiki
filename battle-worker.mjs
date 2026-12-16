import {
  newMuster,
  updateMuster,
  revise,
  musterBattle,
} from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/muster";
import {
  actor,
  applyCommand,
  initialBattle,
} from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import {
  configure,
  adoptEdition,
} from "./vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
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
    case "move":
      return keys(a, "key type") && typeof a.key === "string";
    case "rotate":
      return keys(a, "facing type") && Number.isInteger(a.facing);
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
        "operations",
        "retire",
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
  const { manage, ...user } = await auth.json();
  const stub = (name) => env.BATTLES.get(env.BATTLES.idFromName(name));
  const call = (name, data) =>
    stub(name).fetch("https://room/internal", {
      method: "POST",
      body: JSON.stringify({ input: data, user }),
    });
  const account = "account:" + user.id;
  const directory = "operations:v1";
  // Index only authenticated, successful room reads. Never trust a client-supplied summary.
  const index = async (rows) => {
    if (!rows.length) return;
    try {
      await call(directory, {
        type: "index",
        rows: rows.map((r) => ({
          room: r.room,
          updated: r.updated,
          status: r.status,
          finished: r.finished || !!r.state?.system?.result,
        })),
      });
    } catch {
      /* repaired on the next lobby or room read */
    }
  };
  if (input.type === "operations" || input.type === "retire") {
    if (!manage) return fail("Нет права управления комнатами", 403);
    if (input.type === "retire") {
      if (
        !keys(input, "confirm revision room type updated v visit") ||
        input.confirm !== true ||
        typeof input.room !== "string" ||
        !uuid.test(input.room) ||
        ![input.revision, input.updated, input.visit].every(
          Number.isSafeInteger,
        )
      )
        return fail("Проверьте подтверждение");
      const res = await call(input.room, input);
      if (res.ok) await index([await res.clone().json()]);
      return res;
    }
    if (
      !keys(input, "filter page type v") ||
      !["all", "waiting", "active", "finished", "idle"].includes(
        input.filter,
      ) ||
      !Number.isSafeInteger(input.page) ||
      input.page < 1 ||
      input.page > 1000000
    )
      return fail("Проверьте фильтр");
    const { ids, more } = await (
      await call(directory, {
        type: "directory",
        page: input.page,
        filter: input.filter,
      })
    ).json();
    const rooms = await Promise.all(
      ids.map(async (room) => {
        try {
          const res = await call(room, { type: "inspect", room });
          if (res.ok) return await res.json();
        } catch {}
        return { room, missing: true };
      }),
    );
    return reply({ rooms, more });
  }
  if (input.type === "lobby") {
    if (!keys(input, "type v")) return fail("Лишние поля");
    const { rooms } = await (await call(account, { type: "list" })).json();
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
    await index(summaries);
    return reply({
      rooms: summaries.sort(
        (a, b) => b.updated - a.updated || a.room.localeCompare(b.room),
      ),
      missing,
    });
  }
  if (input.type === "list") return call(account, { type: "list" });
  if (input.type === "create") {
    if (
      !(input.scenario === "muster"
        ? keys(input, "gold map scenario side type v") &&
          keys(input.map, "name terrain")
        : keys(input, "scenario side type v")) ||
      !["red", "blue"].includes(input.side) ||
      (input.scenario !== "muster" &&
        !SCENARIOS.some((s) => s.id === input.scenario))
    )
      return fail("Проверьте сценарий и сторону");
    const quota = await call(account, { type: "reserve" });
    if (!quota.ok) return quota;
    input.room = crypto.randomUUID();
  }
  if (typeof input.room !== "string" || !uuid.test(input.room))
    return fail("Неверный код");
  if (ws)
    return stub(input.room).fetch("https://room/socket", {
      headers: { Upgrade: "websocket", "x-player": user.id },
    });
  if (
    input.type !== "create" &&
    !keys(
      input,
      input.type === "draft"
        ? "army ready revision room type v"
        : input.type === "command"
          ? "command op room type v"
          : "room type v",
    )
  )
    return fail("Лишние поля");
  if (input.type !== "close") {
    const publication = await identity(
      new Request(new URL("/api/battle-rules", url)),
    );
    if (!publication.ok)
      return fail("Не удалось получить боевую конституцию", 503);
    input.edition = await publication.json();
  }
  const response = await call(input.room, input);
  if (response.ok && ["join", "create"].includes(input.type))
    await call(account, { type: "remember", room: input.room });
  const metadata = response.headers.get("x-room-index");
  if (metadata) {
    await index([JSON.parse(metadata)]);
    const publicResponse = new Response(response.body, response);
    publicResponse.headers.delete("x-room-index");
    return publicResponse;
  }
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
      const id = request.headers.get("x-player");
      const r = this.db.get("room");
      if (
        !r ||
        r.status === "closed" ||
        !Object.values(r.players).some((p) => p.id === id)
      )
        return fail("Нет доступа", 403);
      if (this.ctx.getWebSockets().length >= 8 || this.limited("connect", 12))
        return fail("Лимит подключений", 429);
      const [client, server] = Object.values(new WebSocketPair());
      this.db.put("visit", (this.db.get("visit") || 0) + 1);
      this.ctx.acceptWebSocket(server, [id]);
      this.notify({ type: "presence" });
      return new Response(null, { status: 101, webSocket: client });
    }
    const { input, user } = await request.json();
    const result = this.ctx.storage.transactionSync(() =>
      this.process(input, user),
    );
    if (result.changed)
      this.notify(
        { type: "changed", revision: result.state.revision },
        result.privateEdit ? user.id : undefined,
      );

    const response = reply(result, result.code || 200);
    if (result.state && (result.changed || input.type === "join")) {
      response.headers.set(
        "x-room-index",
        JSON.stringify({
          room: result.room,
          updated: result.updated,
          status: result.status,
          finished: !!result.state.system?.result,
        }),
      );
    }
    return response;
  }
  process(input, user) {
    const { type, room, op, command } = input;
    if (type === "directory" || type === "index") {
      const sql = this.ctx.storage.sql;
      sql.exec(
        "CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, updated INTEGER, status TEXT)",
      );
      sql.exec(
        "CREATE INDEX IF NOT EXISTS by_status ON rooms(status,updated DESC,id)",
      );
      sql.exec("CREATE INDEX IF NOT EXISTS by_date ON rooms(updated DESC,id)");
      if (type === "index") {
        for (const row of input.rows)
          sql.exec(
            "INSERT INTO rooms VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,status=excluded.status WHERE excluded.updated>rooms.updated",
            row.room,
            row.updated ?? 0,
            row.finished || row.status === "closed" ? "finished" : row.status,
          );
        return {};
      }
      const where = {
        all: "1",
        waiting: "status='waiting'",
        active: "status IN ('active','deploying')",
        finished: "status='finished'",
        idle:
          "status='waiting' AND updated>0 AND updated<" +
          (Date.now() - 7 * 86400000),
      }[input.filter];
      const ids = sql
        .exec(
          "SELECT id FROM rooms WHERE " +
            where +
            " ORDER BY updated DESC,id LIMIT 13 OFFSET ?",
          (input.page - 1) * 12,
        )
        .toArray()
        .map((x) => x.id);
      return { ids: ids.slice(0, 12), more: ids.length > 12 };
    }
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
      const rooms = this.db.get("recent") || [];
      if (type === "remember")
        this.db.put(
          "recent",
          [room, ...rooms.filter((id) => id !== room)].slice(0, 12),
        );
      return { rooms };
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
          input.scenario === "muster" ? "line-clash" : input.scenario,
          crypto.randomUUID(),
        ),
      };
      if (input.scenario === "muster") {
        try {
          r.muster = newMuster(input.gold, input.map, input.edition);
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
    if (type === "inspect" || type === "retire") {
      const visit = this.db.get("visit") || 0;
      const online = this.ctx
        .getWebSockets()
        .filter((ws) => ws.readyState === 1).length;
      const revision = r.state.revision;
      const finished = !!r.state.system?.result;
      const eligible =
        r.status === "waiting" &&
        !finished &&
        Object.keys(r.players).length === 1 &&
        !online &&
        !!r.updated;
      if (type === "inspect")
        return {
          room,
          created: r.created,
          updated: r.updated,
          revision,
          visit,
          online,
          eligible,
          title: r.muster
            ? "Наём · " + r.muster.field.name
            : (SCENARIOS.find((x) => x.id === r.state.scenarioId)?.name ??
              r.state.scenarioId),
          players: Object.values(r.players).map((p) => p.name),
          status: finished ? "finished" : r.status,
        };
      if (r.status === "closed")
        return {
          room,
          updated: r.updated,
          status: r.status,
          message: "Уже закрыта",
        };
      if (
        !eligible ||
        input.visit !== visit ||
        input.updated !== r.updated ||
        input.revision !== revision
      )
        return { code: 409, error: "Комната изменилась или занята" };
      const previous = r.updated;
      r.status = "closed";
      r.updated = Math.max(Date.now(), previous + 1);
      this.db.put("room", r);
      this.db.put("audit:retire", {
        actor: user.id,
        room,
        previous,
        revision,
        visit,
        at: r.updated,
      });
      return { room, status: r.status, updated: r.updated, message: "Закрыта" };
    }
    let side = Object.keys(r.players).find((s) => r.players[s].id === user.id);
    if (!side && type === "join" && r.status === "waiting") {
      side = r.players.blue ? "red" : "blue";
      r.players[side] = user;
      r.status = r.muster ? "deploying" : "active";
      changed = true;
    }
    if (side && type === "join" && !changed && r.status === "waiting")
      this.db.put("visit", (this.db.get("visit") || 0) + 1);
    if (!side)
      return { code: 403, error: "Свободного места нет или доступ закрыт" };
    if (type === "summary") {
      const acting = r.state.units.find((u) => u.id === actor(r.state))?.side;
      return {
        room,
        side,
        status: r.status,
        updated: r.updated,
        finished: !!r.state.system?.result,
        scenario: r.state.scenarioId,
        gold: r.muster?.gold,
        mapName: r.muster?.field.name,
        opponent: r.players[side === "blue" ? "red" : "blue"]?.name ?? null,
        round: r.state.units.length ? r.state.round : 0,
        turn:
          !r.state.system?.result && r.status === "active" && acting === side,
        interrupt: r.state.opportunities.length > 0,
      };
    }
    if (type !== "sync" && this.limited(side, 35))
      return { code: 429, error: "Слишком частые запросы" };
    const current = r.state.system?.edition ?? r.muster?.edition;
    const edition = input.edition;
    if (
      edition &&
      (!current || current.id < edition.id) &&
      r.status !== "closed" &&
      !r.state.system?.result
    ) {
      if (r.muster && !r.state.units.length) updateMuster(r.muster, edition);
      else {
        const hired =
          r.muster && !r.state.system
            ? Object.fromEntries(r.state.units.map((u) => [u.id, u.code]))
            : undefined;
        r.state = adoptEdition(r.state, edition, r.muster?.field, hired);
        r.rules = 2;
        r.last = undefined;
      }
      changed = true;
    }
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
    if (type === "close" && r.owner === user.id && r.status !== "closed") {
      r.status = "closed";
      changed = true;
    } else if (type === "close" && r.owner !== user.id)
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
          const next = applyCommand(state, command);
          if (next === state)
            error = "Позиция изменилась или действие недоступно";
          else {
            this.db.put("op:" + op, { command, side });
            this.db.put("rev:" + next.revision, op);
            r.state = next;
            r.last = command;
            changed = true;
          }
        }
      }
    }
    if (changed) {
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
      status: r.status,
      state: r.state,
      privateEdit,
      mode: r.muster
        ? { gold: r.muster.gold, field: r.muster.field }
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
