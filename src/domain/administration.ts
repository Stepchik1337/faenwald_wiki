import { allows, type Account } from "./accounts";
export const canReviewReports = (actor: Account | null) =>
  allows(actor, "reports.read.all") && allows(actor, "reports.review");
export const canUseRegistry = (actor: Account | null) =>
  allows(actor, "state.read.all") ||
  allows(actor, "state.activate") ||
  allows(actor, "state.archive") ||
  allows(actor, "state.transfer") ||
  allows(actor, "state.members.manage");

export const reportLabels = {
  complete: "Сдали отчёт",
  draft: "Заполняют черновик",
  new: "Не начали отчёт",
  outside: "Вне отчётности хода",
  overdue: "Имеют задолженность",
  unreviewed: "Ожидают ознакомления",
  attention: "Требуют внимания",
};
export const reviewLabels = {
  SEEN: "Просмотрен",
  ATTENTION: "Требует внимания",
} as const;
export type ReviewStatus = keyof typeof reviewLabels;
export type RegistrySort =
  | "name"
  | "activity"
  | "population"
  | "treasury"
  | "taxes"
  | "productivity"
  | "exploitation"
  | "technology";
export const registrySorts: Record<RegistrySort, string> = {
  name: "Название",
  activity: "Последнее изменение",
  population: "Население",
  treasury: "Казна",
  taxes: "Налоговый доход",
  productivity: "Производительность",
  exploitation: "Эксплуатация",
  technology: "Развитие",
};
export type OfficeQuery = Record<string, string | string[] | undefined>;
export const value = (raw: unknown, limit = 120) =>
  typeof raw === "string" ? raw.trim().slice(0, limit) : "";
export function officeHref(
  path: string,
  query: OfficeQuery,
  changes: Record<string, string | number | undefined> = {},
) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...query, ...changes })) {
    if (Array.isArray(v)) for (const item of v) params.append(k, item);
    else if ((typeof v === "string" && v) || typeof v === "number")
      params.set(k, String(v));
  }
  return params.size ? `${path}?${params}` : path;
}
