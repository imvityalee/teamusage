/** The Seat prices card: the plans the team's usage names, the price typed for each and what a refused save says. */

export const en = {
  pricesTitle: "Seat prices",
  pricesNote: "Type in what the team pays a month for a seat on each plan; prices are not taken from a price list. The company view compares them with usage at API prices, and that comparison is an estimate.",
  pricesEmpty: "No plans yet. A plan appears here the month after usage first arrives on it.",
  pricesLoading: "Loading the plans…",
  pricesLoadFailed: "Could not load the prices.",
  priceUnit: "US dollars a month",
  priceNotSet: "Not set",
  pricesSave: "Save prices",
  pricesSaved: "Prices saved.",
  priceErr: "A price is a number from 0 to {max} US dollars.",
};

export const ru: Record<keyof typeof en, string> = {
  pricesTitle: "Цены подписок",
  pricesNote: "Введите, сколько команда платит в месяц за подписку на каждом тарифе: цены ниоткуда не подставляются. Обзор по компании сравнивает их с расходом по ценам API, и это сравнение приблизительное.",
  pricesEmpty: "Тарифов пока нет. Тариф появится здесь в месяце, следующем за первым расходом по нему.",
  pricesLoading: "Загружаем тарифы…",
  pricesLoadFailed: "Не удалось загрузить цены.",
  priceUnit: "долларов США в месяц",
  priceNotSet: "Не задана",
  pricesSave: "Сохранить цены",
  pricesSaved: "Цены сохранены.",
  priceErr: "Цена — число от 0 до {max}, в долларах США.",
};
