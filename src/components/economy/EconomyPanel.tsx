"use client";

import { TWO_THIRDS } from "@/domain/economy/constants";
import { limitReason, type EconomyResult } from "@/domain/economy/calculate";
import type { EconomyInput } from "@/domain/economy/types";
import { Issues, Metric, NumericField, number, percent } from "./Fields";

const fields = [
  ["population", "Население", false],
  ["growth", "Прирост населения за ход", true],
  ["productivityLimit", "Технологический лимит P", true],
  ["exploitationLimit", "Технологический лимит E", true],
  ["technology", "Технологическое развитие T", false],
  ["wealthModifier", "Временный модификатор богатства", false],
] as const;

function Scale({
  label,
  value,
  tech,
  mutual,
  max,
  change,
}: {
  label: string;
  value: number;
  tech: number;
  mutual: number;
  max: number;
  change: (n: number) => void;
}) {
  const stop = Number.isFinite(max) ? Math.min(1, Math.max(0, max)) * 100 : 0;
  const marker =
    Number.isFinite(tech) && tech >= 0 && tech <= 1 ? tech * 100 : null;
  return (
    <div className="economy-scale">
      <NumericField
        label={label}
        value={value}
        fraction
        change={(n) => change(n ?? NaN)}
      />
      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => change(event.currentTarget.valueAsNumber)}
        aria-label={label + " — шкала"}
        aria-valuetext={percent(value) + ". Допустимо до " + percent(max)}
        style={{
          background: `linear-gradient(to right,#a8b470 0 ${stop}%,#853d4d ${stop}% 100%)`,
        }}
      />
      <div className="economy-track" aria-hidden="true">
        <span style={{ left: stop + "%" }} className="economy-cap-marker" />
        {marker !== null && (
          <span
            style={{ left: marker + "%" }}
            className="economy-tech-marker"
          />
        )}
      </div>
      <p className="economy-scale-note">
        Текущее {value === TWO_THIRDS ? "2/3" : percent(value)} · технология{" "}
        {percent(tech)} · допустимо до <strong>{percent(max)}</strong>. Бордовая
        зона выше предела.{" "}
        {Number.isFinite(max) && limitReason(tech, mutual) + "."}
      </p>
    </div>
  );
}

export function EconomyPanel({
  title,
  input,
  result,
  change,
  share,
  changeShare,
  lockedPopulation = false,
}: {
  title: string;
  input: EconomyInput;
  result: EconomyResult;
  change: (patch: Partial<EconomyInput>) => void;
  share: number;
  changeShare?: (n: number) => void;
  lockedPopulation?: boolean;
}) {
  const r = result.result;
  return (
    <section className="economy-card economy-panel" aria-label={title}>
      <div className="economy-card-head">
        <h2>{title}</h2>
        <span className={r ? "economy-positive" : "economy-negative"}>
          {r ? "✓ Допустимо" : "× Недопустимо"}
        </span>
      </div>
      <div className="economy-fields">
        {lockedPopulation && (
          <p>Подтверждённое население · {number(input.population)}</p>
        )}
        {fields
          .filter(([id]) => !lockedPopulation || id !== "population")
          .map(([id, label, fraction]) => (
            <NumericField
              key={id}
              label={label}
              value={input[id]}
              fraction={fraction}
              change={(n) => change({ [id]: n ?? NaN })}
            />
          ))}
        {changeShare && (
          <NumericField
            label="Доля сюзерена S"
            value={share}
            fraction
            change={(n) => changeShare(n ?? NaN)}
          />
        )}
      </div>
      <Scale
        label="Производительность P"
        value={input.productivity}
        tech={input.productivityLimit}
        mutual={result.pCap}
        max={result.pMax}
        change={(productivity) => change({ productivity })}
      />
      <Scale
        label="Эксплуатация E"
        value={input.exploitation}
        tech={input.exploitationLimit}
        mutual={result.eCap}
        max={result.eMax}
        change={(exploitation) => change({ exploitation })}
      />
      <button
        type="button"
        className="economy-fraction"
        onClick={() =>
          change({ productivity: TWO_THIRDS, exploitation: TWO_THIRDS })
        }
      >
        Установить P = E = 2/3
      </button>
      <p className="economy-scale-note">
        Лимиты технологии сохраняются. В поле шкалы также можно ввести 2/3.
      </p>
      <Issues issues={result.issues} />
      <dl className="economy-metrics">
        <Metric
          label="Население следующего хода"
          value={
            Number.isFinite(input.population) &&
            input.population >= 0 &&
            input.growth >= 0 &&
            input.growth <= 1
              ? result.nextPopulation
              : null
          }
        />
        <Metric label="Базовое богатство" value={r?.wealthBase} />
        <Metric label="Итоговое богатство K" value={r?.wealth} />
        <div className="economy-metric">
          <dt>Фактическая налоговая ставка R</dt>
          <dd>{r ? percent(r.rate) : "—"}</dd>
        </div>
        <Metric label="Коэффициент со штрафом M" value={r?.mix} />
        <Metric label="Итоговая доходность Q" value={r?.yieldRate} />
        <Metric label="Налоговый доход" value={r?.tax} />
      </dl>
      <details className="economy-details">
        <summary>Как рассчитан налог</summary>
        <p>
          N = {number(input.population)}, G = {percent(input.growth)}, P ={" "}
          {percent(input.productivity)}, E = {percent(input.exploitation)}, T ={" "}
          {number(input.technology)}, ΔK = {number(input.wealthModifier)}, S ={" "}
          {percent(share)}.
        </p>
        <p>
          N следующего хода = ROUND(N × (1 + G), 0) ={" "}
          {number(result.nextPopulation)}.
        </p>
        <p>
          Kбаза = (T − 0,5E) × (1 + 0,2P + 1,9P × (T − 1)^1,16) ={" "}
          {number(r?.wealthBase)}.<br />K = Kбаза + ΔK = {number(r?.wealth)}.
        </p>
        <p>
          R = 0,2 + 0,5 × E^1,35 = {r ? percent(r.rate) : "—"}.<br />M = 1 −
          (0,6 + 0,4 × (T − 1)) × P × E = {number(r?.mix)}.<br />Q = R × K × M ={" "}
          {number(r?.yieldRate)}.
        </p>
        <p>
          Налог = N текущего хода × Q × S = <strong>{number(r?.tax)}</strong>.
        </p>
      </details>
    </section>
  );
}
