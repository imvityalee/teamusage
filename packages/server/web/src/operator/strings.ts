import { translator, type Table } from "../site/i18n.js";

/** Everything `/operator` says, in English (also written in operator.html) and Russian. */

const en = {
  title: "Operator · teamusage",
  language: "Language",
  noscript: "This page needs JavaScript to show the teams.",
  loading: "Loading…",
  failedText: "The server could not be reached.",
  refusedText: "The server refused the request ({status}).",
  tryAgain: "Try again",
  signedOutTitle: "Sign in to open the operator page",
  signInGithub: "Sign in with GitHub",
  notOperatorTitle: "This page is for the operator of this service.",
  notOperatorText: "You are signed in as @{login}.",
  yourTeams: "Your teams",
  signOut: "Sign out",
  signOutFailed: "Could not sign out. Try again.",
  heading: "Teams",
  countLine: "{count} of {max}",
  empty: "No team has been created yet.",
  noMatch: "No team matches “{query}”.",
  searchLabel: "Search teams",
  searchPlaceholder: "Team or owner",
  colTeam: "Team",
  colOwner: "Owner",
  colCreated: "Created",
  colMembers: "Members",
  colMachines: "Machines",
  colRows: "Usage rows",
  colLastSync: "Last sync",
  never: "Never",
  notSyncing: "Not syncing",
  noOwner: "—",
};

export type OperatorKey = keyof typeof en;

const ru: Record<OperatorKey, string> = {
  title: "Оператор · teamusage",
  language: "Язык",
  noscript: "Чтобы показать команды, этой странице нужен JavaScript.",
  loading: "Загрузка…",
  failedText: "Не удалось связаться с сервером.",
  refusedText: "Сервер отклонил запрос ({status}).",
  tryAgain: "Повторить",
  signedOutTitle: "Войдите, чтобы открыть страницу оператора",
  signInGithub: "Войти через GitHub",
  notOperatorTitle: "Эта страница предназначена для оператора сервиса.",
  notOperatorText: "Вы вошли как @{login}.",
  yourTeams: "Ваши команды",
  signOut: "Выйти",
  signOutFailed: "Не удалось выйти. Попробуйте ещё раз.",
  heading: "Команды",
  countLine: "{count} из {max}",
  empty: "Пока не создано ни одной команды.",
  noMatch: "Нет команд по запросу «{query}».",
  searchLabel: "Поиск команд",
  searchPlaceholder: "Команда или владелец",
  colTeam: "Команда",
  colOwner: "Владелец",
  colCreated: "Создана",
  colMembers: "Участники",
  colMachines: "Устройства",
  colRows: "Записи использования",
  colLastSync: "Последняя отправка",
  never: "Никогда",
  notSyncing: "Не отправляет данные",
  noOwner: "—",
};

export const strings: Table<OperatorKey> = { en, ru };
export const t = translator(strings);
