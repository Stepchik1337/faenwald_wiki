export const provinceKinds = {
  land: "Суша",
  island: "Остров",
  archipelago: "Архипелаг",
} as const;
export type Province = {
  id: number;
  name: string;
  aliases: string[];
  kind: keyof typeof provinceKinds;
  article: string | null;
  version: number;
  archived: boolean;
};
export type Labels = Record<
  number,
  { name: string; href: string | null; kind: Province["kind"] }
>;
