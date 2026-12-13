import { HEX_FILL_POINTS, HEX_SIZE } from "./hex-layout";
import type { MoveTarget } from "../state/battle-state";
import { useSignals } from "@preact/signals-react/runtime";
import {
  movementRange,
  movingUnitId,
  moveTargets,
  movesLeftOf,
} from "../state/battle-state";
import type { Route } from "../state/horizon";
import { cellOf, hoveredKey } from "../state/grid-state";
import styles from "./move-target.module.css";

// The dart the rotation handles carry, drawn at the size a whole hex affords:
// tip, one barb, the notch between them, the other barb. Pointing straight up,
// and turned to the direction the step goes in.
const ARROW_LENGTH = HEX_SIZE * 0.42;
const ARROW_WIDTH = HEX_SIZE * 0.3;
const ARROW_POINTS = [
  `0,${(-ARROW_LENGTH).toFixed(2)}`,
  `${ARROW_WIDTH.toFixed(2)},${(ARROW_LENGTH * 0.72).toFixed(2)}`,
  `0,${(ARROW_LENGTH * 0.28).toFixed(2)}`,
  `${(-ARROW_WIDTH).toFixed(2)},${(ARROW_LENGTH * 0.72).toFixed(2)}`,
].join(" ");

const points = (cost: number) => String(cost / 1e6).replace(".", ",");
const stepCost = (target: MoveTarget) => target.cost ?? 1e6;
function focusRoute() {
  return movementRange.value.get(hoveredKey.value ?? "");
}

export function MoveHint() {
  useSignals();
  const id = movingUnitId.value;
  if (!id) return null;
  const route = focusRoute();
  const step = moveTargets.value.find((t) => t.key === hoveredKey.value);
  const left = Math.round(movesLeftOf(id) * 1e6);
  if (step && route && route.cost < stepCost(step)) {
    return (
      <output className={styles.hint}>
        {stepCost(step) > left
          ? "Нажатие · накопление"
          : "Шаг " + points(stepCost(step)) + " ОД"}{" "}
        ·{" "}
        {route.pivot && !route.previous?.previous
          ? "с поворотом " + route.facing + "°"
          : "обход"}{" "}
        за {points(route.cost)} ОД
      </output>
    );
  }
  return (
    <output className={styles.hint}>
      {step && stepCost(step) > left
        ? "Накопление · не хватает " + points(stepCost(step) - left) + " ОД"
        : route
          ? "Путь " +
            points(route.cost) +
            " ОД · останется " +
            points(left - route.cost) +
            " · поворотов " +
            route.turns
          : !movementRange.value.size && !moveTargets.value.length
            ? "Нет доступных шагов"
            : "↗ Шаг · цифры — ОД за путь · ↻ поворот"}
      {!step && !route && moveTargets.value.some((t) => stepCost(t) > left)
        ? " · + накопление"
        : ""}
    </output>
  );
}

function MoveTargetLayer({ targets }: { targets: MoveTarget[] }) {
  useSignals();
  const id = movingUnitId.value;
  if (!id) return null;
  const left = Math.round(movesLeftOf(id) * 1e6);
  const trail = new Set<string>();
  for (let r: Route | undefined = focusRoute(); r; r = r.previous)
    trail.add(r.key);
  return (
    <>
      <g pointerEvents="none">
        {[...movementRange.value.values()].map((r) => {
          const cell = cellOf(r.key);
          if (!cell || targets.some((t) => t.key === r.key)) return null;
          return (
            <g
              key={r.key}
              transform={`translate(${cell.x} ${cell.y})`}
              data-reachable={r.key}
              data-cost={r.cost / 1e6}
            >
              <polygon
                points={HEX_FILL_POINTS}
                className={trail.has(r.key) ? styles.route : styles.range}
              />
              <text className={styles.price} y={5}>
                {r.turns ? "↻ " : ""}
                {points(r.cost)}
              </text>
            </g>
          );
        })}
      </g>
      {targets.map((target) => (
        <MoveTargetHex
          key={target.key}
          target={target}
          cheaper={
            (movementRange.value.get(target.key)?.cost ?? Infinity) <
            stepCost(target)
          }
          partial={stepCost(target) > left}
          lit={trail.has(target.key)}
        />
      ))}
    </>
  );
}

function MoveTargetHex({
  target,
  partial,
  cheaper,
  lit,
}: {
  target: MoveTarget;
  partial: boolean;
  cheaper: boolean;
  lit: boolean;
}) {
  const cell = cellOf(target.key);
  if (cell === null) {
    return null;
  }

  // The fill carries the cell key and takes the pointer itself, so the canvas
  // reads the same hex off it that the terrain underneath would have given —
  // and the hover state is then plain CSS. The arrow lies over the fill and
  // lets the pointer through, or crossing onto it would read as leaving the hex.
  return (
    <g
      className={styles.target}
      transform={`translate(${cell.x.toFixed(2)} ${cell.y.toFixed(2)})`}
    >
      <polygon
        className={partial ? styles.partial : lit ? styles.route : styles.fill}
        data-step={target.key}
        data-cell-key={target.key}
        points={HEX_FILL_POINTS}
      />
      <text pointerEvents="none" y={28} className={styles.price}>
        {partial ? "+" : ""}
        {points(stepCost(target))}
        {cheaper ? " ↻" : ""}
      </text>
      <g transform={`rotate(${target.direction})`}>
        <polygon className={styles.arrow} points={ARROW_POINTS} />
      </g>
    </g>
  );
}

export { MoveTargetLayer };
