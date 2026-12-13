import { expect, it } from "vitest";
import {
  defaults,
  resolve,
  casualties,
  type Contact,
} from "@/domain/battle-rules";
const r = structuredClone(defaults);
r.params.ratio = 100;
const t = r.troops;
const c: Contact = {
  a: t[8],
  b: t[1],
  count: 100,
  health: 120,
  face: "front",
  mode: "melee",
  run: 2,
  cover: 0,
  origin: "plain",
  target: "plain",
};
it("03 · разбег, раздельный предел, строй, тыл", () => {
  expect(resolve(r, { ...c, b: t[4] }).raw[0]).toBe(37);
  expect(resolve(r, { ...c, run: 20, b: t[4] }).morale).toBeGreaterThan(75);
  expect(resolve(r, { ...c, run: 20, b: t[4] }).health).toBe(75);
  expect(resolve(r, { ...c, a: t[4], cover: 2 }).health).toBe(15);
  expect(resolve(r, { ...c, a: t[4], cover: 1 }).health).toBe(20);
  expect(resolve(r, { ...c, a: t[1], face: "rear" })).toMatchObject({
    health: 23,
    morale: 23,
  });
  expect(resolve(r, { ...c, a: t[12], mode: "direct" }).health).toBe(40);
});
it("04 · высота учитывается один раз", () =>
  expect(resolve(r, { ...c, a: t[4], origin: "hills" }).raw[0]).toBe(31.25));
it("05 · потери отдельно от тактического здоровья", () => {
  expect(casualties(r, 100, 0.5, true).total).toBe(25);
  expect(casualties(r, 100, 0.5, false, 3).healed).toBe(0);
  expect(casualties(r, 100, 0.5, true, 12).total).toBeCloseTo(7.5);
});

it("CF §2.3 · защита тяжёлых и уязвимость тыла принадлежат цели", () => {
  for (const b of [t[2], t[5]]) {
    const a = t[12];
    for (const shooter of [a, { ...a, id: "custom", base: a.id }])
      expect(resolve(r, { ...c, a: shooter, b, mode: "direct" }).health).toBe(
        40,
      );
    expect(resolve(r, { ...c, a: t[9], b, mode: "arc" }).health).toBe(3);
  }
  expect(resolve(r, { ...c, a: t[1], b: t[9], face: "rear" }).health).toBe(15);
  expect(resolve(r, { ...c, a: t[4], b: t[1], face: "rear" }).health).toBe(38);
  expect(
    resolve(r, { ...c, b: t[2], cover: 2, origin: "hills", target: "crag" })
      .raw[0],
  ).toBeCloseTo(8.325);
});
