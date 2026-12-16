import { preload } from "react-dom";
import { memo, useRef, useState, type ComponentProps } from "react";
import { HEX_SIZE, hexWidth } from "../hex/hex-layout";
import {
  counterRoot,
  counterURL,
  fraction,
  rankLabel,
  turnDelta,
} from "./heraldry";
import styles from "./unit.module.css";
import type { UnitStats } from "../state/units-state";
import type { AttackDamage } from "../state/attack-strategies";

const size = hexWidth(HEX_SIZE) * 0.7;
const half = size / 2;
type Face = { code: string; side?: string; base?: string };
function useToken({ code, side, base }: Face) {
  const url = counterURL(code, side, base);
  preload(url, { as: "image", type: "image/webp" });
  const [failed, fail] = useState("");
  const src = failed === url ? counterURL("", side) : url;
  return {
    src,
    onError: src === counterURL("", side) ? undefined : () => fail(url),
  };
}
export function CounterIcon({
  code,
  side,
  base,
  ...props
}: Face & Omit<ComponentProps<"img">, "src">) {
  const token = useToken({ code, side, base });
  return <img alt="" {...props} {...token} />;
}
function Gauge({
  y,
  value,
  max,
  loss = 0,
  color,
}: {
  y: number;
  value: number;
  max: number;
  loss?: number;
  color: string;
}) {
  const ratio = fraction(value, max),
    end = fraction(value - loss, max);
  return (
    <g transform={`translate(-15 ${y})`}>
      <rect width="34" height="2.45" rx="1" fill="#100f0e" />
      <rect
        className={styles.gauge}
        width="34"
        height="2.45"
        rx="1"
        fill={color}
        style={{ transform: `scaleX(${ratio})` }}
      />
      {ratio > end && (
        <rect
          className={styles.barDoomed}
          x={34 * end}
          width={34 * (ratio - end)}
          height="2.45"
        />
      )}
    </g>
  );
}
function Facing({ degrees }: { degrees: number }) {
  const angle = useRef(degrees);
  angle.current += turnDelta(((angle.current % 360) + 360) % 360, degrees);
  return (
    <g
      className={styles.iconTurn}
      style={{ transform: `rotate(${angle.current}deg)` }}
    >
      <circle fill="none" r={HEX_SIZE} />
      <path
        d="M0 -38 L8 -26 L0 -29 L-8 -26Z"
        fill="#ffe4a3"
        stroke="#1b1511"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </g>
  );
}
type Props = Face & {
  facing?: number;
  selected?: boolean;
  active?: boolean;
  target?: boolean;
  leader?: boolean;
  done?: boolean;
  rank?: number;
  left?: number;
  stats?: UnitStats;
  maximum?: Pick<UnitStats, "health" | "morale">;
  damage?: AttackDamage | null;
};
export const HeraldicCounter = memo(function HeraldicCounter(props: Props) {
  const { side, selected, active, target, leader, stats, maximum, damage } =
    props;
  const { src, onError } = useToken(props);
  const rank = rankLabel(props.rank);
  const rim = target
    ? "#ff7765"
    : selected
      ? "#ffe6af"
      : active
        ? "#ffc04e"
        : null;
  return (
    <g
      data-counter={props.code}
      data-facing={props.facing}
      data-side={side}
      pointerEvents="none"
    >
      <rect
        x={-half + 1}
        y={-half + 2}
        width={size - 2}
        height={size}
        rx="5"
        fill="#100b07"
        opacity=".8"
      />
      <image
        href={src}
        onError={onError}
        x={-half}
        y={-half}
        width={size}
        height={size}
        opacity={props.done && !active && !selected ? 0.7 : 1}
      />
      <path
        d="M-21 -20V20"
        stroke={
          side === "red" ? "#d05248" : side === "blue" ? "#5195d1" : "#aaa28a"
        }
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity=".8"
      />
      {rim && (
        <rect
          x={-half - 0.6}
          y={-half - 0.6}
          width={size + 1.2}
          height={size + 1.2}
          rx="5"
          stroke={rim}
          strokeWidth="2"
          fill="none"
        />
      )}
      {active && (
        <path
          d="M-25 -16V-25H-16 M16 25H25V16"
          stroke="#fff4b1"
          strokeWidth="3"
          fill="none"
        />
      )}
      {leader && (
        <g transform="translate(-19 -18)">
          <circle r="8" fill="#261d13" stroke="#e0b56a" />
          <image
            href={counterRoot + "ruler.webp"}
            x="-7"
            y="-7"
            width="14"
            height="14"
          />
        </g>
      )}
      {rank && (
        <text
          className={styles.rank}
          x={size * (142 / 256 - 0.5)}
          y={size * (222 / 256 - 0.5)}
          fontSize={(size * 38) / 256}
        >
          {rank}
        </text>
      )}
      {stats && maximum && (
        <g
          className={damage ? undefined : styles.gauges}
          transform={rank ? "translate(-19 -1) scale(.2 1)" : "none"}
        >
          <Gauge
            y={15.4}
            value={stats.health}
            max={maximum.health}
            loss={damage?.health}
            color="#edbd70"
          />
          <Gauge
            y={18.9}
            value={stats.morale}
            max={maximum.morale}
            loss={damage?.morale}
            color="#a8c591"
          />
        </g>
      )}
      {stats && props.left !== undefined && (
        <g className={styles.detail}>
          {[stats.attack, props.left].map(
            (v, i) =>
              String(v).length <= 2 && (
                <g key={i} transform={`translate(29.5 ${i ? 6 : -6})`}>
                  <rect
                    x="-5"
                    y="-5"
                    width="10"
                    height="10"
                    rx="2"
                    fill="#171716"
                    stroke="#9e845c"
                    strokeWidth=".6"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={i ? "#bce3cf" : "#ffdc9b"}
                    fontSize="7"
                    fontWeight="bold"
                  >
                    {v}
                  </text>
                </g>
              ),
          )}
        </g>
      )}
      {props.facing !== undefined && <Facing degrees={props.facing} />}
    </g>
  );
});
