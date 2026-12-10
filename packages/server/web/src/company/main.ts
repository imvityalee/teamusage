import type { CompanyView } from "@teamusage/shared";
import { busyRetry } from "../dashboard/busy-retry.js";
import type { Text } from "../dashboard/strings.js";
import type { Lang } from "../lang.js";
import { paintAccount, paintAgentAccount } from "../site/account.js";
import { applyText, languageSwitch } from "../site/i18n.js";
import { reloadWhenRestored } from "../site/restored.js";
import { me, type MeAnswer } from "../site/session.js";
import { signOutButton } from "../site/sign-out.js";
import { dashboardPath, teamParam } from "../site/team-param.js";
import { showView } from "../site/views.js";
import { failureText, type Failure } from "../team/failure.js";
import { namesOff, pageDate } from "./address.js";
import { getCompany } from "./api.js";
import { drawBody, slotsOf } from "./body.js";
import { accessOf, answerView, isTooLarge, type Access, type PageView } from "./page-view.js";
import { strings, tc } from "./strings.js";
import { paintTools } from "./title-tools.js";
import { paintTitleRow } from "./title-row.js";

/**
 * `/company?team=<id>`: reads the session and the company view together, then draws the blocks the answer holds or
 * one panel. Each block is a module; `body.ts` puts them in their containers.
 */

const team = teamParam(location.search);
const byId = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const ui = {
  views: Array.from(document.querySelectorAll<HTMLElement>("[data-view]")),
  failedText: byId("failed-text"),
  status: byId("status"),
  retry: byId<HTMLButtonElement>("retry"),
  dashboard: byId("nav-dashboard"),
};
const slots = slotsOf(document);

let lang: Lang = languageSwitch(document, (next) => {
  lang = next;
  paint();
});
let view: PageView | "loading" = team === null ? "notFound" : "loading";
let login: string | null = null;
/** A member signed in from their agent: the header says so, as the dashboard does. */
let member = false;
let access: Access | null = null;
let answer: CompanyView | null = null;
let failure: Failure = { kind: "failed" };
/** What the busy wait says: shown in the status line while the page waits, and in the failure when the second try was busy too. */
let waiting: Text | null = null;
let retrying = false;

const signOut = signOutButton(document, () => tc(lang, "signOutFailed"), dropAnswer);
const retryBusy = busyRetry(() => void load());

function dropAnswer(): void {
  answer = null;
  access = null;
}

function paint(): void {
  applyText(document, strings, lang, "title");
  if (view === "page" && access !== null && answer !== null) {
    document.title = tc(lang, "teamTitle", { team: access.name });
    paintTitleRow(document, lang, access.name, answer);
    if (team !== null) {
      drawBody(document, lang, answer, slots, { team, managerOf: access.manages ? team : null });
      paintTools(document, lang, { teamName: access.name, view: answer, search: location.search });
    }
  }
  showView(ui.views, view === "busy" ? "loading" : view);
  ui.status.hidden = waiting === null || view !== "busy";
  ui.status.textContent = waiting !== null && view === "busy" ? waiting(lang) : "";
  ui.failedText.textContent = waiting !== null && view === "failed" ? waiting(lang) : isTooLarge(failure) ? tc(lang, "tooLarge") : failureText(lang, failure);
  ui.retry.hidden = isTooLarge(failure);
  ui.retry.disabled = retrying;
  if (member && view !== "signedOut") paintAgentAccount(document, tc(lang, "fromAgent"));
  else paintAccount(document, view === "signedOut" ? null : login);
  signOut.paint();
}

/** What a page that is not `page` blames: the company's answer, or the session's own refusal. */
function failureOf(session: MeAnswer, result: Awaited<ReturnType<typeof getCompany>>): Failure {
  if (session.kind === "me" || session.kind === "none") return result;
  return session.kind === "refused" ? { kind: "sessionRefused", status: session.status } : { kind: "failed" };
}

/** Reads the session and the company view together; the blocks are drawn only when both let the person in. */
async function load(): Promise<void> {
  if (team === null) return;
  const wasRetry = retryBusy.begin();
  const now = new Date();
  const [session, result] = await Promise.all([me(), getCompany(team, pageDate(location.search, now), namesOff(location.search))]);
  login = session.kind === "me" && session.me.kind === "user" ? session.me.login : null;
  member = session.kind === "me" && session.me.kind === "member";
  const reach = accessOf(team, session);
  const next = typeof reach === "string" ? reach : answerView(result);
  dropAnswer();
  waiting = null;
  if (next === "busy") {
    const retryAfterSec = result.kind === "refused" ? (result.retryAfterSec ?? 0) : 0;
    waiting = retryBusy.answer(retryAfterSec, wasRetry);
  }
  failure = failureOf(session, result);
  if (next === "page" && typeof reach !== "string" && result.kind === "ok") {
    access = reach;
    answer = result.value;
  }
  view = next === "busy" && wasRetry ? "failed" : next;
  paint();
}

/** One load at a time: Try again stays on screen, disabled, until the answer; a second failure gives it focus back. */
async function retry(): Promise<void> {
  if (retrying) return;
  retrying = true;
  paint();
  await load();
  retrying = false;
  paint();
  if (view === "failed") ui.retry.focus();
}

ui.retry.addEventListener("click", () => void retry());
if (team !== null) ui.dashboard.setAttribute("href", dashboardPath(team));
reloadWhenRestored(window);
paint();
void load();
