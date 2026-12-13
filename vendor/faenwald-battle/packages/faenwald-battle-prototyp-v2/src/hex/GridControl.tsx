import { signal } from "@preact/signals-react";
import { useSignals } from "@preact/signals-react/runtime";
import styles from "./hex-canvas.module.css";

const visible = signal(true),
  opacity = signal(32);
export function GridControl() {
  useSignals();
  return (
    <details className={styles.gridControl}>
      <summary title="Настройки сетки" aria-label="Настройки сетки">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M12 5l6 3.5v7L12 19l-6-3.5v-7zM12 5V1m0 18v4M6 8.5l-4-2m4 9l-4 2m16-9l4-2m-4 9l4 2" />
        </svg>
      </summary>
      <div>
        <label>
          <input
            type="checkbox"
            checked={visible.value}
            onChange={(e) => (visible.value = e.currentTarget.checked)}
          />{" "}
          Сетка
        </label>
        <label>
          Непрозрачность · {opacity.value}%
          <input
            type="range"
            min="0"
            max="100"
            step="1"
            value={opacity.value}
            disabled={!visible.value}
            onChange={(e) => (opacity.value = Number(e.currentTarget.value))}
          />
        </label>
      </div>
    </details>
  );
}
export function useGridColor() {
  useSignals();
  return "rgb(46 35 26 / " + (visible.value ? opacity.value : 0) + "%)";
}
