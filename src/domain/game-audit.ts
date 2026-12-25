export const auditEvents = {
  "province.import": "Импорт геометрии провинций",
  "province.edit": "Изменение провинции",
  "battle.draft": "Черновик боевой конституции",
  "battle.publish": "Публикация боевой конституции",
  "wiki.featured": "Изменение подборки главной страницы",
  "effect.economy.rule": "Настройка влияния на экономику",
  "effect.grant": "Выдача модификатора",
  "effect.configure": "Настройка условий модификатора",
  "effect.extend": "Изменение срока модификатора",
  "effect.correct": "Исправление модификатора",
  "effect.revoke": "Прекращение модификатора",

  "reform.metric.create": "Создание показателя реформ",
  "reform.metric.update": "Изменение показателя реформ",
  "reform.range.update": "Изменение диапазона реформ",
  "reform.criteria.publish": "Публикация критериев реформ",
  "order.reform.publish": "Публикация оценки реформы",
  "order.reform.grant": "Выдача эффекта реформы",
  "order.reform.correct": "Исправление результата реформы",

  "order.submit": "Подача приказа",
  "order.revise": "Повторная подача приказа",
  "order.withdraw": "Отзыв приказа",
  "order.review": "Начало рассмотрения приказа",
  "order.assign": "Назначение судьи по приказу",
  "order.return": "Возврат приказа на доработку",
  "order.publish": "Публикация вердикта",
  "order.correct": "Исправление вердикта",
  "order.visibility": "Изменение публичности приказа",

  "analytics.visibility": "Изменение публичности показателя",
  "turn.create": "Создание хода",
  "turn.start": "Начало хода",
  "turn.complete": "Завершение хода",
  "turn.extend": "Продление хода",
  "turn.schedule.update": "Изменение расписания ходов",
  "turn.pause": "Приостановка смены ходов",
  "turn.resume": "Возобновление смены ходов",
  "turn.force_advance": "Принудительная смена хода",
  "role.create": "Создание роли",
  "role.edit": "Редактирование роли",
  "role.delete": "Удаление роли",
  "role.grant": "Назначение роли",
  "role.revoke": "Отзыв роли",
  "role.bootstrap": "Первичное назначение ординария",
  "permission.grant": "Выдача разрешения роли",
  "permission.revoke": "Отзыв разрешения роли",
  "permission.update": "Изменение разрешений роли",
  "user.permission.grant": "Выдача индивидуального разрешения",
  "user.permission.revoke": "Отзыв индивидуального разрешения",
  "account.suspend": "Приостановка доступа",
  "account.reactivate": "Восстановление доступа",
  "state.create": "Создание государства",
  "state.edit": "Редактирование государства",
  "state.status": "Изменение статуса государства",
  "state.member.transfer": "Передача государства",
  "state.member.grant": "Назначение управляющего",
  "state.member.revoke": "Отзыв управляющего",
  "economy.edit": "Сохранение экономики",
  "wiki.publish": "Публикация статьи",
  "wiki.save": "Сохранение статьи",
  "wiki.status": "Изменение статуса статьи",
  "wiki.category.save": "Сохранение категории",
  "wiki.category.delete": "Удаление категории",
  "wiki.tag.save": "Сохранение тега",
  "wiki.tag.merge": "Объединение тегов",
  "report.create": "Создание отчёта",
  "report.submit": "Подача отчёта",
  "report.review": "Административное ознакомление с отчётом",
  "report.review.update": "Изменение отметки ознакомления",
  "report.approve": "Утверждение отчёта",
  "report.reject": "Отклонение отчёта",
  "report.correct": "Исправление отчёта",
} as const;

export type AuditAction = keyof typeof auditEvents;

export function auditEventName(action: string) {
  return Object.hasOwn(auditEvents, action)
    ? auditEvents[action as AuditAction]
    : action;
}

export const auditModes = {
  all: "Все связанные действия",
  actor: "Пользователь совершил действие",
  target: "Действие совершено в отношении пользователя",
} as const;

export type AuditMode = keyof typeof auditModes;
