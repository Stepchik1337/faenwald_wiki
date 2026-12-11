import { z } from "zod";

export const roles = [
  "PLAYER",
  "EDITOR",
  "JUDGE",
  "ADMIN",
  "SUPERADMIN",
] as const;
export type GameRole = (typeof roles)[number];
export const roleNames: Record<GameRole, string> = {
  PLAYER: "Игрок",
  EDITOR: "Редактор",
  JUDGE: "Судья",
  ADMIN: "Администратор",
  SUPERADMIN: "Ординарий",
};

export const permissions = [
  "wiki.article.read.restricted",
  "wiki.article.read.private",
  "wiki.article.create",
  "wiki.article.edit",
  "wiki.article.publish",
  "wiki.article.archive",
  "wiki.article.delete",
  "wiki.taxonomy.manage",
  "state.create",
  "state.read.own",
  "state.read.all",
  "state.edit.own",
  "state.edit.all",
  "state.activate",
  "state.archive",
  "state.transfer",
  "state.members.manage",
  "economy.read.own",
  "economy.read.all",
  "economy.edit.own",
  "economy.edit.all",
  "users.manage",
  "roles.assign",
  "roles.manage",
  "audit.read",
] as const;
export type Permission = (typeof permissions)[number];
export type Account = {
  id: string;
  handle: string;
  name: string;
  created_at: string;
  roles: GameRole[];
  permissions: Permission[];
};

export const allows = (account: Account | null, permission: Permission) =>
  account?.permissions.includes(permission) ?? false;

export const loginSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9_-]{2,31}$/,
    "Логин: от 3 до 32 символов, латиница, цифры, дефис или подчёркивание.",
  );
export const passwordSchema = z
  .string()
  .min(12, "Пароль должен содержать минимум 12 символов.")
  .max(72)
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Пароль должен занимать не более 72 байт.",
  );
export const registrationSchema = z
  .strictObject({
    login: loginSchema,
    password: passwordSchema,
    confirmation: z.string().max(72),
  })
  .refine((value) => value.password === value.confirmation, {
    path: ["confirmation"],
    message: "Пароли не совпадают.",
  });

export function canManagePlatform(account: Account | null) {
  const capabilities: Permission[] = [
    "users.manage",
    "roles.manage",
    "audit.read",
    "state.activate",
    "state.archive",
    "state.members.manage",
    "state.transfer",
  ];
  return capabilities.some((permission) => allows(account, permission));
}
