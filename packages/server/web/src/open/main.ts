import { initials } from "../format.js";
import type { Lang } from "../lang.js";
import { request } from "../site/http.js";
import { applyText, languageSwitch, translator } from "../site/i18n.js";
import { tokenOf } from "../site/fragment-token.js";
import { reloadWhenRestored } from "../site/restored.js";
import { sessionRefusedText } from "../site/session-refused.js";
import { me } from "../site/session.js";
import { reloadOnTokenLink } from "../site/token-link.js";
import { listsView } from "../site/views.js";
import { opener, type OpenView } from "./open.js";
import { strings } from "./strings.js";

/** `/open`: reads the link's token, takes it out of the address before any request, and draws what the opener decides. */

/** How long the link's opening runs before its text is drawn, so a normal opening shows no flash of text. */
const OPENING_DELAY_MS = 400;

const token = tokenOf(location.hash);
history.replaceState(null, "", "/open");

const t = translator(strings);
const byId = (id: string) => document.getElementById(id) as HTMLElement;
const ui = {
  views: Array.from(document.querySelectorAll<HTMLElement>("[data-view]")),
  parts: Array.from(document.querySelectorAll<HTMLElement>("[data-views]")),
  login: byId("login"),
  initials: byId("initials"),
  failedText: byId("failed-text"),
  githubLine: byId("gh-line"),
  codeLine: byId("code-line"),
  openMember: byId("open-member") as HTMLButtonElement,
  retry: byId("retry") as HTMLButtonElement,
  stay: byId("stay") as HTMLButtonElement,
};

let lang: Lang = languageSwitch(document, (next) => {
  lang = next;
  paint();
});
/** True once the opening has run for OPENING_DELAY_MS. */
let openingDrawn = false;
let openingTimer: ReturnType<typeof setTimeout> | undefined;

const go = (path: "/" | "/dashboard" | "/teams"): void => location.replace(path);
const state = opener({ token, me, request, go });

/** Starts the delay of the opening's text when the view becomes "opening", and drops it when the view moves on. */
function timeOpening(view: OpenView): void {
  if (view !== "opening") {
    clearTimeout(openingTimer);
    openingTimer = undefined;
    openingDrawn = false;
  } else if (openingTimer === undefined) {
    openingTimer = setTimeout(() => {
      openingDrawn = true;
      paint();
    }, OPENING_DELAY_MS);
  }
}

/** A part of the page is shown in the views it names; of the two sign-in lines, the one this server offers. */
function partShown(el: HTMLElement, view: OpenView): boolean {
  if (!listsView(el, view)) return false;
  if (el === ui.githubLine) return !state.noAccounts;
  if (el === ui.codeLine) return state.noAccounts;
  return true;
}

function paint(): void {
  const { view } = state;
  applyText(document, strings, lang, "title");
  for (const el of ui.views) el.hidden = el.dataset.view !== view || (view === "opening" && !openingDrawn);
  for (const el of ui.parts) el.hidden = !partShown(el, view);
  const login = state.login ?? "";
  ui.login.textContent = `@${login}`;
  ui.initials.textContent = initials(login.replace(/[-_]+/g, " "));
  ui.failedText.textContent = failedSentence();
  paintBusy();
}

/** The sentence of `failed`: its own line for a server that opens links only from its address, any other refusal inside the page's words, as text. */
function failedSentence(): string {
  const { failure } = state;
  if (failure.kind === "wrongAddress") return t(lang, "wrongAddress");
  if (failure.kind === "sessionRefused") return sessionRefusedText(lang, failure.status);
  if (failure.kind === "refused") return failure.error === "" ? t(lang, "refusedBare") : t(lang, "refusedText", { error: failure.error });
  return t(lang, "failedText");
}

/** While a press is answered its button stays where it was, disabled and busy, and "Stay" waits too. */
function paintBusy(): void {
  for (const b of [ui.openMember, ui.retry, ui.stay]) b.disabled = state.busy;
  for (const b of [ui.openMember, ui.retry]) b.setAttribute("aria-busy", String(state.busy));
}

function onViewChange(): void {
  timeOpening(state.view);
  paint();
}

state.onChange(onViewChange);
ui.openMember.addEventListener("click", () => void state.open());
ui.retry.addEventListener("click", () => void state.open());
// The link is left to expire: nothing is sent.
ui.stay.addEventListener("click", () => go("/teams"));
reloadWhenRestored(window);
reloadOnTokenLink(window);
onViewChange();
