export const metricCategories = {
  demography: "Демография",
  finance: "Финансы",
  economy: "Экономика",
} as const;

export const metricVisibility = {
  OFF: "Отключён",
  PUBLIC: "Публичный",
  PLAYER: "Игрокам после входа",
  ADMIN: "Закрытый служебный",
} as const;
export type Visibility = keyof typeof metricVisibility;
export const defaultVisibility: Visibility = "ADMIN";

type Source = readonly [
  "report_final" | "report_result" | "report_input",
  string,
];
type Formula = { sum: readonly Source[] } | { growth: "absolute" | "rate" };

function metric(
  category: keyof typeof metricCategories,
  title: string,
  unit: string,
  description: string,
  formula: Formula,
) {
  return {
    category,
    title,
    unit,
    description,
    formula,
    format: unit === "%" ? "percent" : "number",
    permission: "analytics.read.restricted",
    order: "desc",
    missing: "unranked",
    visibility: defaultVisibility,
  } as const;
}
const final = (path: string): Source => ["report_final", path];
const result = (path: string): Source => ["report_result", path];

export const metrics = {
  population: metric(
    "demography",
    "Совокупное население",
    "чел.",
    "Сумма населения домена и вассалов после хода.",
    { sum: [final("$.domain.population"), final("$.vassals.population")] },
  ),
  domainPopulation: metric(
    "demography",
    "Население домена",
    "чел.",
    "Население домена после хода.",
    { sum: [final("$.domain.population")] },
  ),
  vassalPopulation: metric(
    "demography",
    "Население вассалов",
    "чел.",
    "Население вассалов после хода.",
    { sum: [final("$.vassals.population")] },
  ),
  populationGrowth: metric(
    "demography",
    "Прирост населения",
    "чел.",
    "Разница между итоговым населением и населением на начало хода.",
    { growth: "absolute" },
  ),
  populationRate: metric(
    "demography",
    "Темп роста населения",
    "%",
    "Прирост относительно начального населения. При нулевой базе темп не определён.",
    { growth: "rate" },
  ),
  treasury: metric(
    "finance",
    "Казна",
    "ден. ед.",
    "Зафиксированный остаток казны после хода, включая дефицит.",
    { sum: [final("$.treasury.opening")] },
  ),
  taxes: metric(
    "finance",
    "Налоговые поступления",
    "ден. ед.",
    "Сумма налогов домена и вассалов из расчёта хода.",
    { sum: [result("$.domain.result.tax"), result("$.vassals.result.tax")] },
  ),
  income: metric(
    "finance",
    "Общие поступления",
    "ден. ед.",
    "Налоги и прочие поступления, учтённые в отчёте.",
    { sum: [result("$.totals.income")] },
  ),
  expenses: metric(
    "finance",
    "Общие расходы",
    "ден. ед.",
    "Сохранённые расходы на приказы и прочие операции.",
    { sum: [result("$.totals.expenses")] },
  ),
  net: metric(
    "finance",
    "Чистый доход",
    "ден. ед.",
    "Общие поступления за вычетом общих расходов.",
    { sum: [result("$.totals.net")] },
  ),
  productivity: metric(
    "economy",
    "Производительность домена",
    "%",
    "Зафиксированная производительность домена.",
    { sum: [final("$.domain.productivity")] },
  ),
  exploitation: metric(
    "economy",
    "Эксплуатация домена",
    "%",
    "Зафиксированная эксплуатация домена. Высокое место означает большее значение показателя.",
    { sum: [final("$.domain.exploitation")] },
  ),
  vassalProductivity: metric(
    "economy",
    "Производительность вассалов",
    "%",
    "Зафиксированная производительность вассалов.",
    { sum: [final("$.vassals.productivity")] },
  ),
  vassalExploitation: metric(
    "economy",
    "Эксплуатация вассалов",
    "%",
    "Зафиксированная эксплуатация вассалов.",
    { sum: [final("$.vassals.exploitation")] },
  ),
  technology: metric(
    "economy",
    "Технологическое развитие домена",
    "T",
    "Зафиксированный технологический коэффициент домена.",
    { sum: [final("$.domain.technology")] },
  ),
  wealth: metric(
    "economy",
    "Коэффициент богатства домена",
    "K",
    "Результат расчёта богатства домена за ход с учтённым модификатором этого отчёта.",
    { sum: [result("$.domain.result.wealth")] },
  ),
} satisfies Record<string, ReturnType<typeof metric>>;
export type MetricId = keyof typeof metrics;
export const metricIds = Object.keys(metrics) as MetricId[];
export const summaryMetrics: MetricId[] = [
  "population",
  "domainPopulation",
  "vassalPopulation",
  "treasury",
  "taxes",
  "expenses",
  "net",
];
export const comparisonMetrics: MetricId[] = [
  "population",
  "treasury",
  "taxes",
  "net",
  "productivity",
  "exploitation",
  "technology",
];

export function formatMetric(
  id: MetricId,
  number: number | null | undefined,
  signed = false,
) {
  if (number == null || !Number.isFinite(number)) return "—";
  return new Intl.NumberFormat("ru-RU", {
    style: metrics[id].format === "percent" ? "percent" : "decimal",
    maximumFractionDigits: 2,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(number);
}
