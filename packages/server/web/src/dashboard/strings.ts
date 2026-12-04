import type { Lang } from "../lang.js";
import { translator, type Table } from "../site/i18n.js";

/** What the dashboard gains on a hosted server: its header, its panels and its new messages, in English (also in index.html) and Russian. */

const en = {
  teamTitle: "teamusage — {team}",
  navLabel: "Team",
  navDashboard: "Dashboard",
  navTeam: "Team",
  companyLink: "Company view",
  ownScore: "Usage score",
  sample: "Sample data",
  createTeam: "Create a team",
  fromAgent: "Signed in from your agent",
  yourTeams: "Your teams",
  signOut: "Sign out",
  signOutFailed: "Could not sign out. Try again.",
  signedOutTitle: "Sign in to see this dashboard",
  memberPrompt: "Team member?",
  openFromAgent: "Open it from your coding agent.",
  signInGithub: "Sign in with GitHub",
  noTeam: "This team was not found, or you no longer have a role in it.",
  busy: "Too many requests for this team's statistics. Retrying in {n} s.",
  stillBusy: "Still too many requests for this team's statistics. Try again in a minute.",
  wrongAddress: "This server accepts sign-in only from its own address. Ask whoever runs it to check TEAMUSAGE_PUBLIC_URL.",
};

export type DashKey = keyof typeof en;

const ru: Record<DashKey, string> = {
  teamTitle: "teamusage — {team}",
  navLabel: "Команда",
  navDashboard: "Дашборд",
  navTeam: "Команда",
  companyLink: "Обзор по компании",
  ownScore: "Балл использования",
  sample: "Пример данных",
  createTeam: "Создать команду",
  fromAgent: "Вы вошли через своего агента",
  yourTeams: "Ваши команды",
  signOut: "Выйти",
  signOutFailed: "Не удалось выйти. Попробуйте ещё раз.",
  signedOutTitle: "Войдите, чтобы открыть этот дашборд",
  memberPrompt: "Вы участник команды?",
  openFromAgent: "Откройте дашборд из своего агента.",
  signInGithub: "Войти через GitHub",
  noTeam: "Команда не найдена, или у вас в ней больше нет роли.",
  busy: "Статистику команды сейчас запрашивают слишком часто. Попробуем ещё раз через {n} с.",
  stillBusy: "Статистику команды всё ещё запрашивают слишком часто. Попробуйте ещё раз через минуту.",
  wrongAddress:
    "Этот сервер разрешает вход только со своего адреса. Попросите того, кто им управляет, проверить настройку TEAMUSAGE_PUBLIC_URL.",
};

export const strings: Table<DashKey> = { en, ru };

export const dt = translator(strings);

/** A message drawn in whichever language the page is in when it paints. */
export type Text = (lang: Lang) => string;

const isKey = (k: string | null): k is DashKey => k !== null && Object.hasOwn(en, k);

/** Fills every `data-dash` element's text and every `data-dash-label` element's aria-label from the table. */
export function applyDashText(doc: Document, lang: Lang): void {
  for (const el of doc.querySelectorAll("[data-dash]")) {
    const key = el.getAttribute("data-dash");
    if (isKey(key)) el.textContent = dt(lang, key);
  }
  for (const el of doc.querySelectorAll("[data-dash-label]")) {
    const key = el.getAttribute("data-dash-label");
    if (isKey(key)) el.setAttribute("aria-label", dt(lang, key));
  }
}
