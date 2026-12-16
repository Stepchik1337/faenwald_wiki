// The UI sounds. One element per sound, built once at module load: a fresh
// element per click would re-decode the clip before its first frame, and the
// delay would land between the click and the sound answering it.
import unitClickUrl from "../../assets/sounds/unit click.mp3";

// Full volume is louder than this sound needs to be. It answers a click, and a
// click is the quietest thing the board reports.
const UNIT_SELECT_VOLUME = 0.5;

const unitSelect = new Audio(unitClickUrl);
unitSelect.preload = "auto";
unitSelect.volume = UNIT_SELECT_VOLUME;

// Answers a unit being selected. A selection made while the sound from the one
// before it is still playing restarts it instead of stacking a second voice on
// top: the two are the same clip, and stacking them only doubles the volume.
function playUnitSelect(): void {
  unitSelect.currentTime = 0;

  // A browser that has taken no gesture yet refuses to play, and says so with a
  // rejected promise. Every call here follows a click, so a refusal is the
  // browser's own business — dropped rather than left to surface as an unhandled
  // rejection.
  void unitSelect.play().catch(() => {});
}

export { playUnitSelect };

// A short original two-tone chime; no asset/network dependency. Unlock only
// after a real browser gesture, and tolerate browsers without Web Audio.
let context: AudioContext | undefined;
export function unlockTurnSound() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => {});
  } catch { /* browser blocks or does not support audio */ }
}
export function playTurnSound() {
  if (!context || context.state !== "running") return;
  const now = context.currentTime;
  [440, 660].forEach((frequency, index) => {
    const oscillator = context!.createOscillator();
    const gain = context!.createGain();
    const start = now + index * 0.13;
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.13, start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.26);
    oscillator.connect(gain); gain.connect(context!.destination);
    oscillator.start(start); oscillator.stop(start + 0.27);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  });
}
