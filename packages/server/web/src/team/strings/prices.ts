/** The Seat prices card: the plans the team's usage names, the price typed for each and what a refused save says. */

export const en = {
  pricesTitle: "Seat prices",
  pricesNote: "Prices are typed in by the owner; nothing reads them from the plans. The company page sets them beside usage at API prices, and that comparison is an estimate.",
  pricesEmpty: "No plans yet. A plan appears here once the team's usage names it.",
  pricesLoading: "Loading the plans…",
  pricesLoadFailed: "Could not load the prices.",
  pricesPlansUnknown: "Could not read which plans the usage names. Only the plans with a price are listed.",
  priceUnit: "US dollars a month",
  priceNotSet: "Not set",
  pricesSave: "Save prices",
  pricesSaved: "Prices saved.",
  priceErr: "A price is a number from 0 to {max} US dollars.",
};

export const ru: Record<keyof typeof en, string> = {
  pricesTitle: "Цены подписок",
  pricesNote: "Цены вводит владелец, из тарифов они не читаются. Страница компании сравнивает их с расходом по ценам API, и это сравнение приблизительное.",
  pricesEmpty: "Тарифов пока нет. Тариф появится здесь, когда его назовёт расход команды.",
  pricesLoading: "Загружаем тарифы…",
  pricesLoadFailed: "Не удалось загрузить цены.",
  pricesPlansUnknown: "Не удалось узнать, какие тарифы названы в расходе. Показаны только тарифы с ценой.",
  priceUnit: "долларов США в месяц",
  priceNotSet: "Не задана",
  pricesSave: "Сохранить цены",
  pricesSaved: "Цены сохранены.",
  priceErr: "Цена — число от 0 до {max}, в долларах США.",
};
