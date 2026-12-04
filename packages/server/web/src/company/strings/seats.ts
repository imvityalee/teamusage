/** What the seats table says. */

export const en = {
  seatsTitle: "Seats",
  seatsMonthNote: "{month}. Usage at API prices is an estimate.",
  seatsUnused: "A seat that nobody connected cannot be seen here, so seats that are paid for and unused are not in this table.",
  colPlan: "Plan",
  colSeats: "Seats",
  colSeatPrice: "Seat price a month",
  colSeatCost: "Seats cost",
  colApiCost: "Usage at API prices (estimate)",
  priceNotSet: "Not set",
  planUnlabelled: "Usage without a plan",
};

export const ru: Record<keyof typeof en, string> = {
  seatsTitle: "Подписки",
  seatsMonthNote: "За {month}: использование по ценам API — оценка.",
  seatsUnused: "Подписку, к которой никто не подключился, здесь не видно, поэтому оплаченные, но неиспользуемые подписки в таблицу не попадают.",
  colPlan: "Тариф",
  colSeats: "Подписки",
  colSeatPrice: "Цена подписки в месяц",
  colSeatCost: "Стоимость подписок",
  colApiCost: "Использование по ценам API (оценка)",
  priceNotSet: "Не задана",
  planUnlabelled: "Использование без тарифа",
};
