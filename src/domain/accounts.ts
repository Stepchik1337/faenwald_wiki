import { z } from "zod";

export const roles = [
  "PLAYER",
  "EDITOR",
  "JUDGE",
  "ADMIN",
  "SUPERADMIN",
] as const;
export type SystemRole = (typeof roles)[number];
export type GameRole = string;
export const roleKey = z
  .string()
  .regex(/^(?:[A-Z]{3,12}|CUSTOM_[a-f0-9]{32})$/);
export const roleNames: Record<string, string> = {
  PLAYER: "Игрок",
  EDITOR: "Редактор",
  JUDGE: "Судья",
  ADMIN: "Администратор",
  SUPERADMIN: "Ординарий",
};

export const permissionCatalog = {
  "battle.rooms.manage": {
    group: "Тактические сражения",
    name: "Управление комнатами",
    description:
      "Просмотр реестра и закрытие пустующих комнат до начала битвы.",
  },
  "effects.read.own": {
    group: "Игровые модификаторы",
    name: "Чтение модификаторов своего государства",
    description:
      "Чтение модификаторов своего государства в пределах предоставленного доступа.",
  },
  "effects.read.all": {
    group: "Игровые модификаторы",
    name: "Реестр всех модификаторов",
    description:
      "Реестр всех модификаторов в пределах предоставленного доступа.",
  },
  "effects.grant": {
    group: "Игровые модификаторы",
    name: "Ручное назначение модификаторов",
    description:
      "Ручное назначение модификаторов в пределах предоставленного доступа.",
  },
  "effects.configure": {
    group: "Игровые модификаторы",
    name: "Настройка срока модификатора",
    description:
      "Настройка срока модификатора в пределах предоставленного доступа.",
  },
  "effects.correct": {
    group: "Игровые модификаторы",
    name: "Исправление модификатора",
    description:
      "Исправление модификатора в пределах предоставленного доступа.",
  },
  "effects.revoke": {
    group: "Игровые модификаторы",
    name: "Прекращение модификатора",
    description:
      "Прекращение модификатора в пределах предоставленного доступа.",
  },
  "effects.history.read": {
    group: "Игровые модификаторы",
    name: "Чтение истории модификаторов",
    description:
      "Чтение истории модификаторов в пределах предоставленного доступа.",
  },

  "reforms.read": {
    group: "Игровые механики",
    name: "Справочник и эффекты реформ",
    description:
      "Чтение опубликованных игровых правил и эффектов своих государств.",
  },
  "reforms.manage": {
    group: "Игровые механики",
    name: "Настройка реформ",
    description: "Управление показателями, диапазонами и версиями критериев.",
  },
  "reforms.evaluate": {
    group: "Игровые механики",
    name: "Оценивание реформ",
    description:
      "Расчёт и подтверждение эффекта в рамках полномочий канцелярии.",
  },

  "orders.read.own": {
    group: "Игровые приказы",
    name: "Чтение приказов своего государства",
    description:
      "Чтение приказов своего государства в государственной канцелярии.",
  },
  "orders.create": {
    group: "Игровые приказы",
    name: "Подача приказов",
    description: "Подача приказов в государственной канцелярии.",
  },
  "orders.revise": {
    group: "Игровые приказы",
    name: "Доработка приказов",
    description: "Доработка приказов в государственной канцелярии.",
  },
  "orders.withdraw": {
    group: "Игровые приказы",
    name: "Отзыв приказов",
    description: "Отзыв приказов в государственной канцелярии.",
  },
  "orders.read.all": {
    group: "Игровые приказы",
    name: "Чтение общей очереди",
    description: "Чтение общей очереди в государственной канцелярии.",
  },
  "orders.review": {
    group: "Игровые приказы",
    name: "Рассмотрение и возврат приказов",
    description:
      "Рассмотрение и возврат приказов в государственной канцелярии.",
  },
  "orders.assign": {
    group: "Игровые приказы",
    name: "Назначение судьи",
    description: "Назначение судьи в государственной канцелярии.",
  },
  "verdicts.draft": {
    group: "Игровые приказы",
    name: "Сохранение черновика вердикта",
    description: "Сохранение черновика вердикта в государственной канцелярии.",
  },
  "verdicts.publish": {
    group: "Игровые приказы",
    name: "Публикация вердикта для государства",
    description:
      "Публикация вердикта для государства в государственной канцелярии.",
  },
  "verdicts.correct": {
    group: "Игровые приказы",
    name: "Исправление опубликованного вердикта",
    description:
      "Исправление опубликованного вердикта в государственной канцелярии.",
  },
  "orders.visibility.manage": {
    group: "Игровые приказы",
    name: "Управление публичным доступом к приказу и вердикту",
    description:
      "Управление публичным доступом к приказу и вердикту в государственной канцелярии.",
  },

  "analytics.settings": {
    group: "Мировая статистика",
    name: "Публичность статистики",
    description: "Управление публикацией рейтингов государств.",
  },
  "analytics.read.restricted": {
    group: "Мировая статистика",
    name: "Закрытая статистика",
    description:
      "Чтение закрытых рейтингов при наличии глобального доступа к отчётам и экономике.",
  },

  "users.read": {
    group: "Пользователи",
    name: "Просмотр карточек пользователей",
    description:
      "Просмотр карточек пользователей в пределах предоставленного доступа.",
  },
  "users.manage": {
    group: "Пользователи",
    name: "Управление пользователями",
    description:
      "Управление пользователями в пределах предоставленного доступа.",
  },
  "users.suspend": {
    group: "Пользователи",
    name: "Приостановка доступа",
    description: "Приостановка доступа в пределах предоставленного доступа.",
  },
  "users.reactivate": {
    group: "Пользователи",
    name: "Восстановление доступа",
    description: "Восстановление доступа в пределах предоставленного доступа.",
  },
  "roles.read": {
    group: "Роли и разрешения",
    name: "Просмотр ролей",
    description: "Просмотр ролей в пределах предоставленного доступа.",
  },
  "roles.create": {
    group: "Роли и разрешения",
    name: "Создание ролей",
    description: "Создание ролей в пределах предоставленного доступа.",
    protected: true,
  },
  "roles.edit": {
    group: "Роли и разрешения",
    name: "Настройка ролей",
    description: "Настройка ролей в пределах предоставленного доступа.",
    protected: true,
  },
  "roles.delete": {
    group: "Роли и разрешения",
    name: "Удаление ролей",
    description: "Удаление ролей в пределах предоставленного доступа.",
    protected: true,
  },
  "roles.assign": {
    group: "Роли и разрешения",
    name: "Назначение ролей",
    description: "Назначение ролей в пределах предоставленного доступа.",
  },
  "roles.revoke": {
    group: "Роли и разрешения",
    name: "Отзыв ролей",
    description: "Отзыв ролей в пределах предоставленного доступа.",
  },
  "roles.manage": {
    group: "Роли и разрешения",
    name: "Управление политикой ролей",
    description:
      "Управление политикой ролей в пределах предоставленного доступа.",
    protected: true,
  },
  "permissions.read": {
    group: "Роли и разрешения",
    name: "Просмотр разрешений",
    description: "Просмотр разрешений в пределах предоставленного доступа.",
  },
  "permissions.grant": {
    group: "Роли и разрешения",
    name: "Выдача индивидуальных разрешений",
    description:
      "Выдача индивидуальных разрешений в пределах предоставленного доступа.",
    protected: true,
  },
  "permissions.revoke": {
    group: "Роли и разрешения",
    name: "Отзыв индивидуальных разрешений",
    description:
      "Отзыв индивидуальных разрешений в пределах предоставленного доступа.",
    protected: true,
  },
  "wiki.article.read.restricted": {
    group: "Энциклопедия",
    name: "Чтение закрытых статей",
    description: "Чтение закрытых статей в пределах предоставленного доступа.",
  },
  "wiki.article.read.private": {
    group: "Энциклопедия",
    name: "Доступ к статьям для администраторов",
    description:
      "Доступ к статьям для администраторов в пределах предоставленного доступа.",
  },
  "wiki.article.create": {
    group: "Энциклопедия",
    name: "Создание статей",
    description: "Создание статей в пределах предоставленного доступа.",
  },
  "wiki.article.edit": {
    group: "Энциклопедия",
    name: "Редактирование статей",
    description: "Редактирование статей в пределах предоставленного доступа.",
  },
  "wiki.article.publish": {
    group: "Энциклопедия",
    name: "Публикация статей",
    description: "Публикация статей в пределах предоставленного доступа.",
  },
  "wiki.article.archive": {
    group: "Энциклопедия",
    name: "Архивация статей",
    description: "Архивация статей в пределах предоставленного доступа.",
  },
  "wiki.article.delete": {
    group: "Энциклопедия",
    name: "Удаление статей",
    description: "Удаление статей в пределах предоставленного доступа.",
  },
  "wiki.taxonomy.manage": {
    group: "Энциклопедия",
    name: "Управление категориями и тегами",
    description:
      "Управление категориями и тегами в пределах предоставленного доступа.",
  },
  "state.create": {
    group: "Государства",
    name: "Создание государств",
    description: "Создание государств в пределах предоставленного доступа.",
  },
  "state.read.own": {
    group: "Государства",
    name: "Чтение своих государств",
    description:
      "Действует только для объектов, к которым есть принадлежность.",
  },
  "state.read.all": {
    group: "Государства",
    name: "Чтение всех государств",
    description: "Чтение всех государств в пределах предоставленного доступа.",
  },
  "state.edit.own": {
    group: "Государства",
    name: "Правка своих государств",
    description:
      "Действует только для объектов, к которым есть принадлежность.",
  },
  "state.edit.all": {
    group: "Государства",
    name: "Правка всех государств",
    description: "Правка всех государств в пределах предоставленного доступа.",
  },
  "state.activate": {
    group: "Государства",
    name: "Утверждение государств",
    description: "Утверждение государств в пределах предоставленного доступа.",
  },
  "state.archive": {
    group: "Государства",
    name: "Архивация государств",
    description: "Архивация государств в пределах предоставленного доступа.",
  },
  "state.transfer": {
    group: "Государства",
    name: "Передача владения",
    description: "Передача владения в пределах предоставленного доступа.",
  },
  "state.members.manage": {
    group: "Государства",
    name: "Управление доступом к государствам",
    description:
      "Управление доступом к государствам в пределах предоставленного доступа.",
  },
  "economy.read.own": {
    group: "Экономика",
    name: "Чтение своей экономики",
    description:
      "Действует только для объектов, к которым есть принадлежность.",
  },
  "economy.read.all": {
    group: "Экономика",
    name: "Чтение всей экономики",
    description: "Чтение всей экономики в пределах предоставленного доступа.",
  },
  "economy.edit.own": {
    group: "Экономика",
    name: "Правка своей экономики",
    description:
      "Действует только для объектов, к которым есть принадлежность.",
  },
  "economy.edit.all": {
    group: "Экономика",
    name: "Правка всей экономики",
    description: "Правка всей экономики в пределах предоставленного доступа.",
  },
  "reports.read.own": {
    group: "Отчётность",
    name: "Чтение собственных отчётов",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "reports.read.all": {
    group: "Отчётность",
    name: "Чтение всех отчётов",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "reports.submit": {
    group: "Отчётность",
    name: "Сдача отчётности",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "reports.review": {
    group: "Отчётность",
    name: "Проверка отчётности",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "reports.correct": {
    group: "Отчётность",
    name: "Исправление отчётов",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "map.province.edit": {
    group: "Интерактивная карта",
    name: "Редактирование провинций",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "map.ownership.edit": {
    group: "Интерактивная карта",
    name: "Изменение владений",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "map.army.manage.own": {
    group: "Интерактивная карта",
    name: "Управление своими армиями",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "map.army.manage.all": {
    group: "Интерактивная карта",
    name: "Управление всеми армиями",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "map.army.read.restricted": {
    group: "Интерактивная карта",
    name: "Чтение закрытых сведений об армиях",
    description: "Зарезервировано для будущего игрового модуля.",
  },
  "turns.manage": {
    group: "Игровое время",
    name: "Управление игровыми ходами",
    description: "Настраивать календарь и управлять сменой глобальных ходов.",
  },
  "audit.read": {
    group: "Администрирование",
    name: "Просмотр журнала действий",
    description:
      "Просмотр журнала действий в пределах предоставленного доступа.",
  },
} satisfies Record<
  string,
  { group: string; name: string; description: string; protected?: boolean }
>;
export const permissions = Object.keys(
  permissionCatalog,
) as (keyof typeof permissionCatalog)[];
export const protectedPermission = (key: Permission) =>
  "protected" in permissionCatalog[key];
export type Permission = (typeof permissions)[number];
export type Account = {
  id: string;
  handle: string;
  name: string;
  created_at: string;
  roles: GameRole[];
  role_labels: Record<string, string>;
  suspended: boolean;
  session_epoch: number;
  permissions: Permission[];
};

export const allows = (account: Account | null, permission: Permission) =>
  Boolean(
    account && !account.suspended && account.permissions.includes(permission),
  );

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
    "analytics.settings",
    "orders.read.all",
    "reforms.manage",
    "effects.read.all",
    "turns.manage",
    "reports.review",
    "users.read",
    "users.manage",
    "roles.read",
    "roles.manage",
    "permissions.read",
    "audit.read",
    "state.read.all",
    "state.activate",
    "state.archive",
    "state.members.manage",
    "state.transfer",
  ];
  return capabilities.some((permission) => allows(account, permission));
}
