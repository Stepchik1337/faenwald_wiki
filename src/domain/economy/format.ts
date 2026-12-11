const numberFormat = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
});
const rateFormat = new Intl.NumberFormat("ru-RU", {
  style: "percent",
  maximumFractionDigits: 8,
});

export function number(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? "—"
    : numberFormat.format(value);
}
export function percent(value: number) {
  return Number.isFinite(value) ? rateFormat.format(value) : "—";
}
