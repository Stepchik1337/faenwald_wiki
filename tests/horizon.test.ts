import { expect, it } from "vitest";
import {
  initialBattle,
  actor,
  applyCommand,
  type Action,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/battle-engine";
import { configure } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/campaign";
import { defaults } from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/constitution";
import {
  horizon,
  type Route,
} from "../vendor/faenwald-battle/packages/faenwald-battle-prototyp-v2/src/state/horizon";

function fixture(horse = false) {
  const rules = structuredClone(defaults);
  rules.params.ratio = 50;
  rules.inclusive = true;
  if (horse) rules.lineup.ЛПо = "ЛКа";
  const s = configure(initialBattle("line-clash", "preview"), {
    id: 7,
    hash: "test",
    rules,
  });
  const u = s.units.find((v) => v.id === actor(s))!;
  u.cell = "0,1";
  u.facing = 0;
  u.left = 2;
  for (const key of Object.keys(s.system!.tiles))
    s.system!.tiles[key] = "plain";
  return { s, u, sys: s.system! };
}

it("каждый путь воспроизводится командами без изменения исходной партии", () => {
  const s = initialBattle("line-clash", "preview");
  const id = actor(s);
  const u = s.units.find((v) => v.id === id)!;
  s.units = [u];
  s.order = [id];
  u.cell = "6,7";
  u.facing = 0;
  const snapshot = structuredClone(s);
  const paths = horizon(s, id);
  expect(paths.get("7,7")?.cost).toBe(2000000);
  expect(paths.get("7,7")?.turns).toBe(1);
  expect(paths.has("6,7")).toBe(false);
  for (const route of paths.values()) {
    let state = s;
    const act = (action: Action) => {
      state = applyCommand(state, {
        action,
        actorId: id,
        battleId: s.battleId,
        revision: state.revision,
      });
    };
    const chain: Route[] = [];
    for (let r: Route | undefined = route; r?.previous; r = r.previous)
      chain.unshift(r);
    for (const step of chain) {
      if (step.pivot) act({ type: "rotate", facing: step.facing });
      act({ type: "move", key: step.key });
    }
    expect(state.units[0].cell).toBe(route.key);
    expect(state.units[0].left).toBe(3 - route.cost / 1e6);
  }
  expect(s).toEqual(snapshot);
  expect(horizon(s, id, new Set(["6,7", "7,7"])).size).toBe(1);
  u.left = 0;
  expect(horizon(s, id).size).toBe(0);
});

it("учитывает дороги, подъём, препятствия и прогресс дорогого шага", () => {
  const { s, u, sys } = fixture();
  const price = () => horizon(s, u.id).get("0,0")?.cost;
  sys.tiles["0,0"] = "path";
  expect(price()).toBe(500000);
  sys.tiles["0,0"] = "hills";
  expect(price()).toBe(2000000);
  sys.tiles["0,0"] = "mountain";
  expect(price()).toBeUndefined();
  sys.tiles["0,0"] = "bog";
  expect(price()).toBeUndefined();
  Object.assign(sys.flags[u.id], { toward: "0,0", progress: 1000000 });
  expect(price()).toBe(2000000);
  s.units.find((v) => v !== u)!.cell = "0,0";
  expect(price()).toBeUndefined();
});
it("учитывает ограничение конницы в лесу и запрет после реакции", () => {
  const { s, u, sys } = fixture(true);
  sys.tiles["0,0"] = "forest";
  expect(horizon(s, u.id).has("0,0")).toBe(true);
  sys.flags[u.id].steps = 1;
  expect(horizon(s, u.id).has("0,0")).toBe(false);
  sys.flags[u.id].reacted = true;
  expect(horizon(s, u.id).size).toBe(0);
});

it("бесплатный поворот копейщика выгоднее бокового шага", () => {
  const { s, u, sys } = fixture();
  sys.flags[u.id].type = "ТКо";
  const price = () => horizon(s, u.id).get("1,1");
  expect(price()?.cost).toBe(1000000);
  expect(price()?.turns).toBe(1);
  sys.flags[u.id].turns = 1;
  expect(price()?.cost).toBe(2000000);
});
