import { memo, useState, type ImgHTMLAttributes } from "react";
import { hexWidth, HEX_SIZE } from "../hex/hex-layout";
import { baseUrl, rankText, ratio, token, type Side } from "./heraldry";
import type { UnitStats } from "../state/units-state";
import css from "./counter.module.css";

const size = hexWidth(HEX_SIZE) * 0.7;
const loaded = new Map<string, HTMLImageElement>();
export function preload(code: string, side: Side) {
  const url = token(code, side);
  if (!loaded.has(url)) {
    const image = new Image();
    image.src = url;
    loaded.set(url, image);
  }
}
type Identity = { code: string; side?: Side; base?: string };
function useArt({ code, side, base }: Identity) {
  const url = token(code, side, base);
  const [bad, fail] = useState("");
  return { url: bad === url ? token("", side) : url, onError: () => fail(url) };
}
export function Portrait({
  code,
  side,
  base,
  ...props
}: Identity & ImgHTMLAttributes<HTMLImageElement>) {
  const art = useArt({ code, side, base });
  return <img {...props} src={art.url} onError={art.onError} />;
}
export function Horses({ occupied = false }: { occupied?: boolean }) {
  return (
    <g
      pointerEvents="none"
      transform={occupied ? "translate(19 17) scale(.54)" : undefined}
      data-horses=""
    >
      <rect
        x={-15}
        y={-13}
        width={30}
        height={26}
        rx={8}
        fill="#26211b"
        stroke="#bc9762"
        strokeWidth={2}
      />
      <image
        x={-13}
        y={-13}
        width={26}
        height={26}
        href={baseUrl + "dismounted_horses.webp"}
      />
      <title>Оставленные кони</title>
    </g>
  );
}
type Gauge = Pick<UnitStats, "health" | "morale">;
export type Insignia = {
  stripe?: string;
  rank?: number;
  leader?: boolean;
  done?: boolean;
  flee?: boolean;
  active?: boolean;
  selected?: boolean;
  target?: boolean;
  left?: number;
  maximum?: Gauge;
};
export const Counter = memo(function Counter({
  code,
  side,
  base,
  angle,
  stripe,
  rank,
  leader,
  done,
  flee,
  active,
  selected,
  target,
  left,
  stats,
  maximum,
  damage,
}: Identity &
  Insignia & { angle: number; stats?: UnitStats; damage?: Gauge | null }) {
  const art = useArt({ code, side, base });
  const label = rankText(rank);
  return (
    <g
      pointerEvents="none"
      data-counter={code}
      data-side={side}
      data-active={active || undefined}
      data-selected={selected || undefined}
    >
      <g transform={"scale(" + size / 256 + ")"}>
        <rect
          x="-127"
          y="-123"
          width="254"
          height="254"
          rx="26"
          fill="#120f0b"
          stroke="#17110d"
          strokeWidth="7"
        />
        <image
          href={art.url}
          onError={art.onError}
          x="-128"
          y="-128"
          width="256"
          height="256"
          opacity={done || flee ? 0.78 : 1}
        />
        {stripe && /^#[a-f0-9]{6}$/i.test(stripe) ? (
          <rect
            x="-128"
            y="-128"
            width="256"
            height="256"
            fill={stripe}
            style={{
              mask:
                "url(" +
                baseUrl +
                "side-mask.png) center / contain no-repeat fill-box",
            }}
          />
        ) : (
          <rect
            x="-112"
            y="-109"
            width="27"
            height="218"
            rx="8"
            fill={
              side === "red"
                ? "#c34b41"
                : side === "blue"
                  ? "#4189ce"
                  : "#928670"
            }
            opacity=".53"
          />
        )}
        {label && (
          <text
            className={css.rank}
            textAnchor="middle"
            x="14"
            y="106"
            fill="#ffeac4"
            fontFamily="Georgia,serif"
            fontSize="38"
          >
            {label}
          </text>
        )}
        {(target || selected || active) && (
          <rect
            x="-128"
            y="-128"
            width="256"
            height="256"
            rx="24"
            fill="none"
            stroke={target ? "#ff7667" : selected ? "#ffe4a3" : "#d4a556"}
            strokeWidth={selected || target ? 10 : 6}
          />
        )}
        {leader && (
          <g data-ruler="">
            <circle
              cx="94"
              cy="-93"
              r="44"
              fill="#231c13"
              stroke="#d3ac69"
              strokeWidth="6"
            />
            <image
              href={baseUrl + "ruler.webp"}
              x="56"
              y="-131"
              width="76"
              height="76"
            />
          </g>
        )}
        {active && (
          <path
            d="M-98 -51l32 40 -32 40 -32 -40Z"
            fill="#ffda82"
            stroke="#352311"
            strokeWidth="6"
          />
        )}
        {flee && (
          <text x="-92" y="38" fill="#fff1bc" fontSize="106">
            !
          </text>
        )}
      </g>
      {stats && maximum && (
        <g className={css.bars}>
          {(["health", "morale"] as const).map((k, i) => {
            const fill = ratio(stats[k], maximum[k]) * 18;
            const loss = Math.min(
              fill,
              ratio(damage?.[k] ?? 0, maximum[k]) * 18,
            );
            return (
              <g
                key={k}
                transform={
                  label
                    ? "translate(" + (i ? 10 : -19) + " 18) scale(.5 1)"
                    : "translate(" + (i ? 1 : -19) + " 18)"
                }
                data-stat={k}
              >
                <rect
                  width="18"
                  height="3.2"
                  fill="#1c1710"
                  stroke="#120e0a"
                  strokeWidth="1.2"
                />
                <rect
                  className={css.fill}
                  width="18"
                  height="3.2"
                  fill={i ? "#efc477" : "#9dce92"}
                  style={{ transform: "scaleX(" + fill / 18 + ")" }}
                />
                {loss > 0 && (
                  <rect
                    x={fill - loss}
                    width={loss}
                    height="3.2"
                    fill="#55352a"
                    className={css.loss}
                  />
                )}
              </g>
            );
          })}
        </g>
      )}
      {left !== undefined && (
        <text x="-28" y="3" textAnchor="middle" className={css.points}>
          {left}
        </text>
      )}
      <g
        data-facing={angle}
        className={css.pointer}
        style={{ transform: "rotate(" + angle + "deg)" }}
      >
        <path
          d="M0 -38 L6 -27 L0 -29 L-6 -27Z"
          fill="#ffe7ad"
          stroke="#24190f"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
});
