import { beforeAll, describe, expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { calculateState } from "@/domain/economy/calculate";
import { INITIAL_ECONOMY } from "@/domain/economy/constants";

if (process.env.TEST_DATABASE_ENGINE !== "postgres") {
  process.env.DATABASE_ENGINE = "pglite";
  process.env.PGLITE_PATH = "memory://";
}
const { db, sql, rows } = await import("@/server/db");
const { loadAccount, registerAccount, verifyCredentials } =
  await import("@/server/accounts");
const { bootstrapOrdinary, changeRole, changeRolePolicy, recentAudit } =
  await import("@/server/game-admin");
const {
  createState,
  editState,
  manageMembership,
  readState,
  saveEconomy,
  setStateStatus,
} = await import("@/server/game-states");
const secret = "local-test-only-password";
const registration = (login: string) => ({
  login,
  password: secret,
  confirmation: secret,
});
const admin = randomUUID();
let player: string;
let outsider: string;
let stateId: string;
const details = {
  name: "Ардена",
  shortName: "АРД",
  government: "Княжество",
  ruler: "Алев",
  capital: "Арден",
  description: "Пограничная земля",
};

beforeAll(async () => {
  for (const name of (await readdir("migrations"))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    if (name.startsWith("003")) {
      await db.execute(sql`INSERT INTO users(id,email,name,password_hash,role)
        VALUES(${admin},'legacy@example.test','Бывший администратор','fixture','Administrator')`);
    }
    for (const statement of (await readFile("migrations/" + name, "utf8"))
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await db.execute(sql.raw(statement));
  }
  player = await registerAccount(registration("ArdenOwner"), "test-address");
  outsider = await registerAccount(registration("GuestPlayer"), "test-address");
});

describe("registration and permissions", () => {
  it("creates a salted account, preserves legacy administration and rejects a duplicate login", async () => {
    expect(await loadAccount(player)).toMatchObject({
      handle: "ardenowner",
      roles: ["PLAYER"],
    });
    const [credential] = await rows<{
      password_hash: string;
      email: string | null;
    }>(db, sql`SELECT password_hash,email FROM users WHERE id=${player}`);
    expect(credential.email).toBeNull();
    expect(credential.password_hash).toMatch(/^\$2b\$12\$/);
    expect(credential.password_hash).not.toBe(secret);
    expect(await loadAccount(admin)).toMatchObject({
      roles: ["ADMIN", "PLAYER"],
    });
    await expect(
      registerAccount(registration("ARDENOWNER"), "test-address"),
    ).rejects.toThrow("занят");
    await expect(
      registerAccount(
        { ...registration("extra"), role: "ADMIN" },
        "test-address",
      ),
    ).rejects.toThrow();
  });

  it("authenticates the login and throttles repeated invalid passwords", async () => {
    expect(
      await verifyCredentials("ARDENOWNER", secret, "test-address"),
    ).toMatchObject({ id: player });
    expect(
      await verifyCredentials("ardenowner", "incorrect", "test-address"),
    ).toBeNull();
    const login = "guestplayer";
    for (let i = 0; i < 10; i++)
      expect(
        await verifyCredentials(login, "incorrect", "test-address"),
      ).toBeNull();
    expect(await verifyCredentials(login, secret, "test-address")).toBeNull();
  });

  it("allows only assigned administrative privileges and logs authorized grants", async () => {
    await expect(changeRole(player, player, "ADMIN", true)).rejects.toThrow(
      "Доступ",
    );
    await expect(changeRole(player, outsider, "JUDGE", true)).rejects.toThrow(
      "Доступ",
    );
    await expect(
      changeRole(admin, outsider, "SUPERADMIN", true),
    ).rejects.toThrow("Доступ");
    await expect(changeRole(admin, admin, "JUDGE", true)).rejects.toThrow(
      "Доступ",
    );
    await changeRole(admin, outsider, "JUDGE", true);
    expect((await loadAccount(outsider))?.roles).toEqual(["JUDGE", "PLAYER"]);
    expect((await loadAccount(outsider))?.permissions).not.toContain(
      "economy.edit.all",
    );
    expect(await recentAudit((await loadAccount(admin))!, 0)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "role.grant",
          object_id: outsider,
          changes: { role: "JUDGE", before: false, after: true },
        }),
      ]),
    );
    await expect(
      changeRolePolicy(admin, "JUDGE", "economy.edit.all", true),
    ).rejects.toThrow("Доступ");
  });
});

describe("state ownership, economy and moderation", () => {
  it("creates a draft and links only the creating player", async () => {
    stateId = await createState(player, details);
    const data = await readState(stateId, await loadAccount(player));
    expect(data?.state).toMatchObject({ status: "DRAFT", membership: "OWNER" });
    expect(data?.economy).toMatchObject({
      version: 1,
      model_version: 2,
      domain: { population: 0 },
    });
    expect(await readState(stateId, null)).toBeNull();
    expect(await readState(stateId, await loadAccount(outsider))).toBeDefined();
    await expect(editState(outsider, stateId, details)).rejects.toThrow(
      "Доступ",
    );
  });

  it("recalculates the original model and keeps the inputs through persistence and conflicts", async () => {
    const input = structuredClone(INITIAL_ECONOMY);
    input.treasury.opening = 300;
    expect(calculateState(input).totals?.income).toBeCloseTo(
      5179.208078444268,
      11,
    );
    await expect(saveEconomy(outsider, stateId, 1, input)).rejects.toThrow(
      "Доступ",
    );
    await expect(
      saveEconomy(player, stateId, 1, { ...input, totals: { closing: 1 } }),
    ).rejects.toThrow();
    await expect(
      saveEconomy(player, stateId, 1, {
        ...input,
        domain: { ...input.domain, productivity: 1, exploitation: 1 },
      }),
    ).rejects.toThrow("предел");
    expect((await saveEconomy(player, stateId, 1, input)).version).toBe(2);
    await expect(saveEconomy(player, stateId, 1, input)).rejects.toThrow(
      "Конфликт",
    );
    const result = await readState(stateId, await loadAccount(player));
    expect(result?.economy).toMatchObject({
      domain: { population: 15000 },
      vassals: { population: 45000 },
      treasury: { opening: 300 },
    });
    expect(result?.economy?.version).toBe(2);
  });

  it("keeps details private when a judge opens the state to public view", async () => {
    await expect(setStateStatus(player, stateId, "ACTIVE")).rejects.toThrow(
      "Доступ",
    );
    await setStateStatus(outsider, stateId, "ACTIVE");
    expect((await readState(stateId, null))?.state.status).toBe("ACTIVE");
    expect((await readState(stateId, null))?.economy).toBeUndefined();
    expect(
      (await readState(stateId, await loadAccount(outsider)))?.economy,
    ).toBeDefined();
    await changeRole(admin, outsider, "JUDGE", false);
    expect(
      (await readState(stateId, await loadAccount(outsider)))?.economy,
    ).toBeUndefined();
  });

  it("grants, revokes and transfers access without reinitializing saved data", async () => {
    await expect(
      manageMembership(player, stateId, "guestplayer", "transfer"),
    ).rejects.toThrow("Доступ");
    await manageMembership(admin, stateId, "guestplayer", "grant");
    expect(
      (await readState(stateId, await loadAccount(outsider)))?.editEconomy,
    ).toBe(true);
    await manageMembership(admin, stateId, "guestplayer", "revoke");
    expect(
      (await readState(stateId, await loadAccount(outsider)))?.economy,
    ).toBeUndefined();
    await manageMembership(admin, stateId, "guestplayer", "transfer");
    const changed = await readState(stateId, await loadAccount(outsider));
    expect(changed?.state).toMatchObject({ id: stateId, membership: "OWNER" });
    expect(changed?.economy).toMatchObject({
      version: 2,
      treasury: { opening: 300 },
    });
    await expect(
      saveEconomy(player, stateId, 2, INITIAL_ECONOMY),
    ).rejects.toThrow("Доступ");
    await setStateStatus(admin, stateId, "ARCHIVED");
    await expect(
      saveEconomy(outsider, stateId, 2, INITIAL_ECONOMY),
    ).rejects.toThrow("Доступ");
  });

  it("promotes a first ordinary only through the operator service and supports permission grants", async () => {
    await bootstrapOrdinary("legacy@example.test");
    await expect(bootstrapOrdinary("guestplayer")).rejects.toThrow("уже");
    await changeRolePolicy(admin, "JUDGE", "economy.edit.all", true);
    await changeRole(admin, outsider, "JUDGE", true);
    expect((await loadAccount(outsider))?.permissions).toContain(
      "economy.edit.all",
    );
  });
});

describe("F-03 administration", () => {
  it("isolates custom roles and verifies delegated rights", async () => {
    const { manageRole } = await import("@/server/game-admin");
    const role = await manageRole(admin, "create", undefined, {
      label: "Викарий",
      description: "Тест полномочий",
    });
    expect(role).toMatch(/^CUSTOM_/);
    await changeRolePolicy(admin, role!, "state.read.all", true, 0);
    await changeRole(admin, player, role!, true);
    expect((await loadAccount(player))?.permissions).toContain(
      "state.read.all",
    );
    await expect(
      changeRolePolicy(admin, role!, "state.read.all", false, 0),
    ).rejects.toThrow("Конфликт");
    await expect(manageRole(admin, "delete", role)).rejects.toThrow("Сначала");
    await expect(manageRole(admin, "delete", "PLAYER")).rejects.toThrow(
      "Доступ",
    );
    await changeRole(admin, player, role!, false);
    await manageRole(admin, "delete", role);
    expect((await loadAccount(player))?.permissions).not.toContain(
      "state.read.all",
    );
  });

  it("unions individual permissions without broadening scoped assignments", async () => {
    const { changeUserPermission } = await import("@/server/game-admin");
    await expect(
      changeUserPermission(player, player, "users.manage", true),
    ).rejects.toThrow("Доступ");
    await expect(
      changeUserPermission(admin, player, "roles.manage", true),
    ).rejects.toThrow("Доступ");
    await changeUserPermission(admin, player, "audit.read", true);
    expect((await loadAccount(player))?.permissions).toEqual(
      expect.arrayContaining(["audit.read", "state.create"]),
    );
    await db.execute(
      sql`INSERT INTO game_user_permissions VALUES(${player},'economy.read.all','STATE',${stateId})`,
    );
    expect((await loadAccount(player))?.permissions).not.toContain(
      "economy.read.all",
    );
    await changeUserPermission(admin, player, "audit.read", false);
    expect((await loadAccount(player))?.permissions).not.toContain(
      "audit.read",
    );
  });

  it("blocks suspended users, rotates their session epoch, and protects the last ordinary", async () => {
    const { setSuspended } = await import("@/server/game-admin");
    await expect(setSuspended(admin, admin, true)).rejects.toThrow("Доступ");
    await expect(changeRole(admin, admin, "SUPERADMIN", false)).rejects.toThrow(
      "Доступ",
    );
    await setSuspended(admin, player, true);
    expect(await loadAccount(player)).toMatchObject({
      suspended: true,
      session_epoch: 1,
      permissions: [],
    });
    await expect(createState(player, details)).rejects.toThrow("Доступ");
    expect(
      await verifyCredentials("ardenowner", secret, "test-address"),
    ).toBeNull();
    await setSuspended(admin, player, false);
    expect(
      await verifyCredentials("ardenowner", secret, "test-address"),
    ).toMatchObject({ sessionEpoch: 2 });
    const log = await recentAudit((await loadAccount(admin))!, 0, {
      action: "account.",
      object: player,
    });
    expect(log.map((e) => e.action)).toEqual(
      expect.arrayContaining(["account.suspend", "account.reactivate"]),
    );
  });

  it("replays the RBAC seed without duplicating mappings", async () => {
    const before = await rows(
      db,
      sql`SELECT count(*)::int AS n FROM game_permissions`,
    );
    const source = await readFile("migrations/004_rbac_controls.sql", "utf8");
    for (const stmt of source
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.startsWith("INSERT")))
      await db.execute(sql.raw(stmt));
    expect(
      await rows(db, sql`SELECT count(*)::int AS n FROM game_permissions`),
    ).toEqual(before);
    expect(await loadAccount(admin)).toMatchObject({
      handle: "legacy@example.test",
      roles: ["ADMIN", "PLAYER", "SUPERADMIN"],
    });
  });
});
