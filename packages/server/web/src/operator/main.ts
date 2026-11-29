import { localIsoDate } from "@teamusage/shared";
import { locale, type Lang } from "../lang.js";
import { paintAccount } from "../site/account.js";
import { request, type ApiResult } from "../site/http.js";
import { applyText, languageSwitch } from "../site/i18n.js";
import { reloadWhenRestored } from "../site/restored.js";
import { me, signInDidNotFinish } from "../site/session.js";
import { signOutButton } from "../site/sign-out.js";
import { showView } from "../site/views.js";
import { isTeamList, type TeamList } from "./rows.js";
import { strings, t } from "./strings.js";
import { teamsTable } from "./teams-table.js";

/**
 * `/operator`: asks who is signed in, then for the list of every team, and shows a sign-in panel, a sentence for a
 * person who is not the operator, the table, or a failure with Try again. It only reads.
 */

type View = "loading" | "failed" | "signedOut" | "notOperator" | "list";

const byId = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const ui = {
  views: Array.from(document.querySelectorAll<HTMLElement>("[data-view]")),
  signInNotice: byId("signin-notice"),
  failedText: byId("failed-text"),
  listHeading: byId("teams-title"),
  operatorLogin: byId("operator-login"),
  countLine: byId("count-line"),
  slot: byId("teams-slot"),
  retry: byId("retry"),
};

/** The notice of a sign-in that did not finish is read once and then taken out of the address, so a reload does not repeat it. */
const signInFailed = signInDidNotFinish(location.search);
if (location.search !== "") history.replaceState(null, "", location.pathname + location.hash);

let lang: Lang = languageSwitch(document, (next) => {
  lang = next;
  paint();
});
let view: View = "loading";
/** The GitHub login of the signed-in person, once known. */
let login: string | null = null;
/** The count line's numbers while the list is on the page. */
let counts: { count: number; max: number } | null = null;
/** The status of a refusal the page has no sentence for; null for a server that could not be reached. */
let refusedStatus: number | null = null;

const table = teamsTable(document, { today: () => localIsoDate(new Date()), lang: () => lang, labelledBy: "teams-title" });
ui.slot.append(table.element);
const signOut = signOutButton(document, () => t(lang, "signOutFailed"), forget);

function paint(): void {
  applyText(document, strings, lang, "title");
  showView(ui.views, view);
  ui.signInNotice.hidden = !(signInFailed && view === "signedOut");
  paintAccount(document, login);
  const format = new Intl.NumberFormat(locale(lang)).format;
  ui.operatorLogin.textContent = login === null ? "" : t(lang, "notOperatorText", { login });
  ui.failedText.textContent = refusedStatus === null ? t(lang, "failedText") : t(lang, "refusedText", { status: refusedStatus });
  ui.countLine.textContent = counts === null ? "" : t(lang, "countLine", { count: format(counts.count), max: format(counts.max) });
  table.paint();
  signOut.paint();
}

function setView(next: View): void {
  view = next;
  paint();
}

/** Takes the teams and the login off the page: what the person may no longer see is not left in the document. */
function forget(): void {
  login = null;
  counts = null;
  refusedStatus = null;
  table.forget();
  setView("loading");
}

function showList(list: TeamList): void {
  counts = { count: list.teams.length, max: list.maxTeams };
  table.show(list.teams);
  setView("list");
}

function fail(status: number | null): void {
  refusedStatus = status;
  setView("failed");
}

/** What the list's answer means: the table, the sign-in panel, "this page is not for you", or a failure. */
function showAnswer(answer: ApiResult<unknown>): void {
  if (answer.kind === "ok") return isTeamList(answer.value) ? showList(answer.value) : fail(null);
  if (answer.kind === "unauthorized") {
    login = null;
    return setView("signedOut");
  }
  if (answer.kind !== "refused") return fail(null);
  if (answer.status === 404) return setView("notOperator");
  fail(answer.status);
}

async function load(): Promise<void> {
  forget();
  const who = await me();
  if (who.kind === "none" || (who.kind === "me" && who.me.kind === "member")) return setView("signedOut");
  if (who.kind === "refused") return fail(who.status);
  if (who.kind !== "me" || who.me.kind !== "user") return fail(null);
  login = who.me.login;
  showAnswer(await request<unknown>("GET", "/api/operator/teams"));
}

/** The button that was pressed leaves the page with its view, which a browser answers by dropping focus, so it goes to Try again after a second failure and to the table's heading after the list. */
async function retry(): Promise<void> {
  await load();
  if (view === "failed") ui.retry.focus();
  if (view === "list") ui.listHeading.focus();
}

ui.retry.addEventListener("click", () => void retry());
reloadWhenRestored(window);
void load();
