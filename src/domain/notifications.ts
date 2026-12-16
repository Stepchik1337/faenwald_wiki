export const notices = {
  assign: "Вам назначен приказ",
  withdraw: "Приказ отозван",
  revise: "Приказ подан повторно",
  review: "Приказ принят на рассмотрение",
  return: "Приказ возвращён на доработку",
  publish: "Вердикт опубликован",
  correct: "Вердикт исправлен",
  grant: "Выдан игровой эффект",
  effect: "Игровой эффект изменён",
  revoke: "Игровой эффект отозван",
} as const;
export type Notice = keyof typeof notices;
