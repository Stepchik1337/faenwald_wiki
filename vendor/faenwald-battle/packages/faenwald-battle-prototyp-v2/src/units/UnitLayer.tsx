import { Counter, Horses, preload, type Insignia } from "./Counter";
import { arc } from "./heraldry";
import { useEffect, useRef, type CSSProperties } from "react";
import { HEX_INSET, HEX_SIZE, hexPoints, hexWidth } from "../hex/hex-layout";
import type { AttackDamage } from "../state/attack-strategies";
import type { Strike } from "../state/battle-state";
import { cellOf } from "../state/grid-state";
import type { Movement, Unit } from "../state/units-state";
import { ICON_VIEWBOX, SWAP_ICON } from "./unit-icons";
import styles from "./unit.module.css";

// The marker stops just short of the terrain hex it stands on, so that hex
// keeps its own outline — and, on the selected cell, the tick running along it.
// Every measurement below is a fraction of the marker size, so a new `HEX_SIZE`
// rescales the whole thing.
const UNIT_HEX_INSET = 5;
const UNIT_HEX_SIZE = HEX_SIZE - HEX_INSET - UNIT_HEX_INSET;
const UNIT_POINTS = hexPoints(UNIT_HEX_SIZE);

// The Оппортун ring runs in the gap the inset above leaves, rather than on the
// marker outline. Both armies wear a strong colour, and a red ring drawn on the
// red one would be a red line on a red field — out here it is drawn against the
// terrain instead, and reads the same on either side.
const OPPORTUNITY_POINTS = hexPoints(UNIT_HEX_SIZE + UNIT_HEX_INSET / 2);

// The swap glyph is drawn upright and reaches the edges of its own viewBox, so it
// needs none of the diagonal arithmetic above — just a size that stays inside the
// marker it covers.
const SWAP_ICON_SCALE = (UNIT_HEX_SIZE * 1.2) / ICON_VIEWBOX;

// One handle per hex facing. A pointy-top hex has a corner in each of these
// directions, so a handle sits on the corner the unit would face.
const FACINGS = [0, 60, 120, 180, 240, 300];

// Handles ride on the marker outline, and are wide enough to be an easy target
// at the fitted zoom.
const HANDLE_RADIUS = UNIT_HEX_SIZE * 0.34;

// A dart inside the handle, drawn pointing straight up and turned to the facing
// with the handle: tip, one barb, the notch between them, the other barb.
const ARROW_LENGTH = HANDLE_RADIUS * 0.62;
const ARROW_WIDTH = HANDLE_RADIUS * 0.46;
const ARROW_POINTS = [
  `0,${(-ARROW_LENGTH).toFixed(2)}`,
  `${ARROW_WIDTH.toFixed(2)},${(ARROW_LENGTH * 0.72).toFixed(2)}`,
  `0,${(ARROW_LENGTH * 0.28).toFixed(2)}`,
  `${(-ARROW_WIDTH).toFixed(2)},${(ARROW_LENGTH * 0.72).toFixed(2)}`,
].join(" ");

// How far the arrow inside a hovered handle creeps the way it points. The
// handle is turned to its facing, so straight up in the arrow's own frame is
// outwards on the board, and the stylesheet only has to know the distance.
const ARROW_NUDGE = ARROW_LENGTH * 0.32;

const HANDLE_MOTION = {
  "--handle-nudge": `${(-ARROW_NUDGE).toFixed(2)}px`,
} as CSSProperties;

// How far the attacker leans into the blow, as a share of the distance to the
// unit it hits. Far enough to read as a lunge, short enough that the marker
// never leaves the hex it is standing on.
const PUNCH_REACH = hexWidth(HEX_SIZE) * 0.3;

type UnitLayerProps = {
  units: Unit[];
  badges?: Map<string, Insignia>;
  horses?: string[];

  // A unit that is not standing where it is drawn: the one being placed or
  // moved, shown on the hex under the pointer.
  preview?: Unit | null;
  // Cell of the unit a move would trade places with.
  swapCellKey?: string | null;
  // Cell of the unit being turned, which is where the handles go. The three
  // callbacks below are only ever used with it.
  rotateCellKey?: string | null;
  onFacingHover?: (facing: number | null) => void;
  onFacingPick?: (facing: number) => void;
  // The unit an armed attack is pointed at, and what the blow would take off it.
  // The marker itself is left alone — the board answers the pointer around it —
  // and the one thing it does is blink the slices of its bars it is about to
  // lose.
  threatenedUnitId?: string | null;
  threatenedDamage?: AttackDamage | null;
  // The blow being played out, if any: the attacker lunges, the unit it lands on
  // is knocked about and flashed.
  strike?: Strike | null;
  // The step being played out, if any: the unit that has moved is drawn on the
  // hex it has arrived at and slid in from the one it left. A list, because a
  // swap walks two units at once — each one back along the way the other came.
  movement?: Movement | Movement[] | null;
  // The two units an open Оппортун stands between: the enemy holding the swing
  // and the unit that provoked it. Both are ringed in a pulsing red for as long
  // as the window is open, so the board says who is about to be hit and by whom
  // before anything moves.
  opportunityAttackerId?: string | null;
  opportunityVictimId?: string | null;
};

// Which end of an open Оппортун a marker is on, if either.
type OpportunityRole = "attacker" | "victim";

// World-space content for `HexCanvas`, drawn after the terrain hexes. The
// units arrive as a prop so each page can feed the layer its own roster.
function UnitLayer({
  badges,
  horses,
  units,
  preview,
  swapCellKey,
  rotateCellKey,
  onFacingHover,
  onFacingPick,
  threatenedUnitId,
  threatenedDamage,
  strike,
  movement,
  opportunityAttackerId,
  opportunityVictimId,
}: UnitLayerProps) {
  const occupied = new Set(units.map((u) => u.cellKey));
  return (
    <>
      {units.map((unit) => (
        <UnitMarker
          info={
            badges?.get(unit.id) ?? {
              maximum: unit.stats,
              selected: rotateCellKey === unit.cellKey,
            }
          }
          damage={unit.id === threatenedUnitId ? threatenedDamage : null}
          key={unit.id}
          movement={movementOf(unit.id, movement)}
          opportunity={opportunityRole(
            unit.id,
            opportunityAttackerId,
            opportunityVictimId,
          )}
          strike={strike}
          unit={unit}
        />
      ))}
      {horses?.map((key) => {
        const cell = cellOf(key);
        return cell ? (
          <g key={key} transform={"translate(" + cell.x + " " + cell.y + ")"}>
            <Horses occupied={occupied.has(key)} />
          </g>
        ) : null;
      })}
      {/* All three last, so they sit over the markers they cover. */}
      {preview === undefined || preview === null ? null : (
        <UnitMarker unit={preview} className={styles.preview} />
      )}
      {swapCellKey === undefined || swapCellKey === null ? null : (
        <SwapOverlay cellKey={swapCellKey} />
      )}
      {rotateCellKey === undefined || rotateCellKey === null ? null : (
        <RotateHandles
          cellKey={rotateCellKey}
          onHover={onFacingHover}
          onPick={onFacingPick}
        />
      )}
    </>
  );
}

// The step this unit is taking, out of the one or several being played out.
// Nothing at all for a unit standing still, which is what every marker but the
// one or two that have moved is doing.
function movementOf(
  unitId: string,
  movement: Movement | Movement[] | null | undefined,
): Movement | null {
  if (movement === undefined || movement === null) {
    return null;
  }

  if (Array.isArray(movement)) {
    return movement.find((step) => step.unitId === unitId) ?? null;
  }

  return movement.unitId === unitId ? movement : null;
}

// Which end of the open Оппортун this unit is on. Nothing at all with no window
// open, which is what the two ids being absent stands for.
function opportunityRole(
  unitId: string,
  attackerId: string | null | undefined,
  victimId: string | null | undefined,
): OpportunityRole | null {
  if (unitId === attackerId) {
    return "attacker";
  }

  if (unitId === victimId) {
    return "victim";
  }

  return null;
}

// A circle on every corner of the marker, each carrying an arrow that points the
// way the unit would face.
function RotateHandles({
  cellKey,
  onHover,
  onPick,
}: {
  cellKey: string;
  onHover?: (facing: number | null) => void;
  onPick?: (facing: number) => void;
}) {
  const cell = cellOf(cellKey);
  if (cell === null) {
    return null;
  }

  return (
    <g transform={`translate(${cell.x.toFixed(2)} ${cell.y.toFixed(2)})`}>
      {FACINGS.map((facing) => {
        // Facing is clockwise from straight up, and the y axis points down.
        const radians = (Math.PI / 180) * facing;
        const x = UNIT_HEX_SIZE * Math.sin(radians);
        const y = -UNIT_HEX_SIZE * Math.cos(radians);

        // Handlers on the group, not the circle: the arrow lies over the circle,
        // and a pointer that crosses onto it must not read as leaving the handle.
        // `rotate` turns the arrow to the facing; the circle does not mind.
        return (
          <g
            className={styles.handle}
            key={facing}
            onClick={() => onPick?.(facing)}
            onPointerEnter={() => onHover?.(facing)}
            onPointerLeave={() => onHover?.(null)}
            style={HANDLE_MOTION}
            transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${facing})`}
          >
            {/* A ring under the disc, at the same size, which the pointer sends
                pulsing out past it. Drawn first so the disc covers it while the
                handle is at rest. */}
            <circle
              className={styles.handleHalo}
              r={HANDLE_RADIUS.toFixed(2)}
            />
            <circle
              className={styles.handleDisc}
              r={HANDLE_RADIUS.toFixed(2)}
            />
            <polygon className={styles.handleArrow} points={ARROW_POINTS} />
          </g>
        );
      })}
    </g>
  );
}

// Washes out the marker on `cellKey` and stamps the swap glyph on it.
function SwapOverlay({ cellKey }: { cellKey: string }) {
  const cell = cellOf(cellKey);
  if (cell === null) {
    return null;
  }

  return (
    <g
      className={styles.swap}
      transform={`translate(${cell.x.toFixed(2)} ${cell.y.toFixed(2)})`}
    >
      <polygon className={styles.swapScrim} points={UNIT_POINTS} />
      {/* Same reading as the unit glyph: centred on its viewBox, then scaled. */}
      <path
        className={styles.swapGlyph}
        d={SWAP_ICON.path}
        strokeWidth={SWAP_ICON.strokeWidth}
        transform={`scale(${SWAP_ICON_SCALE.toFixed(4)}) translate(${-ICON_VIEWBOX / 2} ${-ICON_VIEWBOX / 2})`}
      />
    </g>
  );
}

function UnitMarker({
  info,
  unit,
  className,
  damage,
  strike,
  movement,
  opportunity,
}: {
  info?: Insignia;
  unit: Unit;
  className?: string;
  damage?: AttackDamage | null;
  strike?: Strike | null;
  movement?: Movement | null;
  opportunity?: OpportunityRole | null;
}) {
  // Called before the early return below, because a hook cannot be skipped. The
  // angle it keeps belongs to the unit, not to the hex it stands on.
  useEffect(() => preload(unit.name, unit.side), [unit.name, unit.side]);
  const angle = useTurnedAngle(unit.facing ?? 0);

  const cell = cellOf(unit.cellKey);
  if (cell === null) {
    return null;
  }

  const blow = strike ?? null;
  const attacking = blow !== null && blow.attackerId === unit.id;
  // A blow landed by hand is a lunge. A volley is loosed instead: the shooter
  // leans back into the draw and settles while its arrow crosses the board, and
  // never leaves the hex it is standing on.
  const punching = attacking && blow.kind === "melee";
  const shooting =
    attacking && blow.kind === "canopy" && blow.phase === "flight";
  // The unit under the blow answers when the blow arrives. For a lunge that is
  // the moment it is committed — the lunge carries its own wind-up. For a volley
  // it is the moment the arrow comes down, so the marker stands still while the
  // arrow is in the air and `landed` cuts the wind-up the keyframes open with.
  const struck =
    blow !== null && blow.targetId === unit.id && blow.phase === "impact";
  const landed = struck && blow.kind === "canopy";

  // The lunge is a CSS animation, and a CSS transform on the group would throw
  // away the `transform` attribute that puts the marker on its hex. So the
  // translate stays on the outer group and everything that animates hangs off an
  // inner one. A facing is clockwise from straight up, and the y axis points
  // down, which is where the sign on the second line comes from.
  const radians = blow === null ? 0 : (Math.PI / 180) * blow.direction;

  // Where the step started, as an offset from the hex the unit now stands on.
  // The animation opens the marker there and brings it home.
  const from =
    movement === undefined || movement === null
      ? null
      : cellOf(movement.fromKey);

  const motionStyle = {
    "--punch-dx": `${(PUNCH_REACH * Math.sin(radians)).toFixed(2)}px`,
    "--punch-dy": `${(-PUNCH_REACH * Math.cos(radians)).toFixed(2)}px`,
    "--step-dx": from === null ? "0px" : `${(from.x - cell.x).toFixed(2)}px`,
    "--step-dy": from === null ? "0px" : `${(from.y - cell.y).toFixed(2)}px`,
  } as CSSProperties;

  const bodyClass = [
    styles.marker,
    punching ? styles.punching : "",
    shooting ? styles.shooting : "",
    struck ? styles.struck : "",
    landed ? styles.landed : "",
    from === null ? "" : styles.stepping,
  ]
    .filter((part) => part !== "")
    .join(" ");

  // Keyed on whatever is being played out, so a unit that strikes or steps twice
  // in a row plays the animation twice: same class, same element, and CSS would
  // run it once. A blow wins the slot, because a unit cannot be told to strike
  // and to step at the same time — only one order is armed.
  let replayKey = "still";
  if (punching || shooting || struck) {
    replayKey = `strike-${blow?.seq}`;
  } else if (from !== null) {
    replayKey = `step-${movement?.seq}`;
  }

  return (
    <g
      className={
        className === undefined ? styles.unit : `${styles.unit} ${className}`
      }
      transform={`translate(${cell.x.toFixed(2)} ${cell.y.toFixed(2)})`}
    >
      <g className={bodyClass} key={replayKey} style={motionStyle}>
        {/* Everything the marker draws, under one more group. A CSS animation
            replaces the whole transform of the element it runs on, so the hop a
            step is carried over the gap with has nowhere to go on the group
            above — that one is busy walking the marker across. See `.stepLift`. */}
        <g className={styles.stepLift}>
          <Counter
            code={unit.name}
            side={unit.side}
            angle={angle}
            stats={unit.stats}
            damage={damage}
            {...info}
          />
          {/* The two below are last, so they lie over the whole marker.
              The wash a blow lands with, mounted only for the length of the
              animation. */}
          {struck ? (
            <polygon className={styles.flash} points={UNIT_POINTS} />
          ) : null}
          {/* The Оппортун ring. Drawn as a shape of its own rather than as
              anything on the marker: the marker may be stepping or lunging at
              the same moment, and the two must not fight over one transform. */}
          {opportunity === undefined || opportunity === null ? null : (
            <>
              {/* The unit the swing is aimed at takes the colour over the whole
                  of it as well. The ring says an Оппортун is open; the wash says
                  which end of it this marker is on. */}
              {opportunity === "victim" ? (
                <polygon
                  className={styles.opportunityWash}
                  points={UNIT_POINTS}
                />
              ) : null}
              {/* A dark ring under the red one, at a weight that leaves the red
                  showing through the middle of it. The gap the ring runs in is a
                  couple of px of whatever terrain the unit stands on, and the
                  board has five of those to read against. */}
              <polygon
                className={styles.opportunityShade}
                points={OPPORTUNITY_POINTS}
              />
              <polygon
                className={`${styles.opportunity} ${
                  opportunity === "victim"
                    ? styles.opportunityVictim
                    : styles.opportunityAttacker
                }`}
                points={OPPORTUNITY_POINTS}
              />
            </>
          )}
        </g>
      </g>
    </g>
  );
}

// The angle the glyph is drawn at, which is not the facing it stands for. A
// facing runs 0 to 300 and wraps, so a unit turning from 300 to 0 has turned 60
// degrees to the right — while the number it is drawn at fell by 300, and the
// animation would carry it the long way round. So the drawn angle is kept here
// and only ever moved by the shorter of the two ways to the new facing, which
// leaves it free to run past 360 or below zero.
//
// Written during the render that reads it: the value is worked out from the
// facing handed in rather than held as state, so there is nothing to re-render
// for. A render the facing slept through leaves it where it was.
function useTurnedAngle(facing: number): number {
  const angle = useRef(facing);
  const drawnFacing = useRef(facing);

  if (drawnFacing.current !== facing) {
    angle.current += arc(drawnFacing.current, facing);
    drawnFacing.current = facing;
  }

  return angle.current;
}

export { UnitLayer };
