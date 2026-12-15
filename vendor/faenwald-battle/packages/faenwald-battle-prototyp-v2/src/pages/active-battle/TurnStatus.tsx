import { useEffect, useRef, useState } from "react";
import { useSignals } from "@preact/signals-react/runtime";
import { activationKey, actor } from "../../state/battle-engine";
import { view } from "../../state/battle-state";
import { connected, network, snapshot } from "../../state/network";
import { playTurnSound, unlockTurnSound } from "../../audio/sounds";
import styles from "./active-battle-page.module.css";

const soundKey = "faenwald.battle.turnSound";
function readSound() {
  try { return localStorage.getItem(soundKey) !== "off"; }
  catch { return true; }
}
function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function TurnStatus() {
  useSignals();
  const room = snapshot.value;
  const state = network && room ? room.state : view.value;
  const key = network && room?.status !== "active" ? "" : activationKey(state);
  const unit = key ? state.units.find(u => u.id === actor(state)) : undefined;
  const reaction = !!state.opportunities.length;
  const mine = !network || (!!room && unit?.side === room.side);
  const [sound, setSound] = useState(readSound);
  const [now, setNow] = useState(Date.now);
  const [local, setLocal] = useState({ key, at: Date.now() });
  const last = useRef({ key, battle: state.battleId });
  // Sync responses are authoritative and do not reset the clock after a move.
  const [server, setServer] = useState<{ key: string; at: number } | null>(null);
  useEffect(() => {
    if (room && room.clockKey === key && room.turnStartedAt != null && room.serverTime != null)
      setServer({ key, at: Date.now() - Math.max(0, room.serverTime - room.turnStartedAt) });
  }, [room, key]);
  useEffect(() => {
    setLocal({ key, at: Date.now() });
    setNow(Date.now());
  }, [key]);
  useEffect(() => {
    const previous = last.current;
    if (sound && key && previous.key && key !== previous.key &&
        previous.battle === state.battleId && mine)
      playTurnSound();
    last.current = { key, battle: state.battleId };
  }, [key, state.battleId, mine, sound]);
  // Browser autoplay rules permit audio after a real gesture.
  useEffect(() => {
    if (!sound) return;
    const unlock = () => unlockTurnSound();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [sound]);
  useEffect(() => {
    if (!key) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [key]);
  const start = network && server?.key === key ? server.at : local.key === key ? local.at : now;
  const side = unit?.side;
  const label = state.system?.result || (unit ?
    reaction ? (mine && network ? "Ваш оппортун" : "Оппортун") :
      network ? mine ? "Ваш ход" : "Ход соперника" :
        side === "blue" ? "Ход синих" : "Ход красных"
    : "Ожидание начала боя");
  return <section className={styles.turnStatus} data-side={side}>
    <span className={styles.turnIndicator} aria-hidden="true"/>
    <span className={styles.turnStatusText} role="status">
      <strong>{label}{network && !connected.value && key ? " · нет связи" : ""}</strong>
      {unit && <small>{network && room?.players[unit.side]?.name ? room.players[unit.side]?.name + " · " : ""}{unit.title} · раунд {state.round}</small>}
    </span>
    <span className={styles.turnClock} role="timer" aria-label="Длительность текущего хода">{key ? clock(now - start) : "—"}</span>
    <button className={styles.soundButton} type="button" aria-label="Звук смены хода"
      aria-pressed={sound} title={sound ? "Отключить звук хода" : "Включить звук хода"}
      onClick={() => { const next = !sound; if (next) unlockTurnSound(); setSound(next);
        try { localStorage.setItem(soundKey, next ? "on" : "off"); } catch { /* private browsing */ }
      }}>{sound ? "♪" : "♪ ×"}</button>
  </section>;
}
