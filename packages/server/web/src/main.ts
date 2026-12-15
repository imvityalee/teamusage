import { checkRange, localIsoDate, MAX_RANGE_DAYS, presetRange, type Stats } from "@teamusage/shared";
import { fetchStats } from "./api.js";
import type { Metric } from "./chart.js";
import { busyRetry } from "./dashboard/busy-retry.js";
import { ownScore as ownScoreReader, renderOwnScore } from "./dashboard/own-score.js";
import { dashboardFrame } from "./dashboard/frame.js";
import { wireFilters } from "./dashboard/filter-wiring.js";
import { wireMenus } from "./dashboard/menus.js";
import { rememberFocus, restoreFocus } from "./dashboard/focus.js";
import { applyMemberSearch } from "./dashboard/members-panel.js";
import { newState, type Message, type Preset } from "./dashboard/state.js";
import { dashboardStart } from "./dashboard/start.js";
import type { Text } from "./dashboard/strings.js";
import { ui } from "./dashboard/ui.js";
import { fitPopover, renderChips, renderFilterControls } from "./filterbar.js";
import { anyFilterEmptied, availableTotal, FILTER_KINDS, isActive, prune } from "./filters.js";
import { rangeText } from "./format.js";
import { locale, saveLang, t, type MessageKey } from "./i18n.js";
import { applyStaticText, renderBackLink, renderMember, renderMemberHead, renderNotFound, renderStats } from "./render.js";
import { parseRoute } from "./route.js";

/** Wires state and events. The source is chosen once at start; all drawing goes through `paint()`, so a language switch re-renders everything. */

const say = (key: MessageKey, vars?: Message["vars"]): Text => (lang) => t(lang, key, vars);
const state = newState();

const PRESETS: readonly Preset[] = [30, 90, 180];
const NOTHING: Stats["available"] = { agents: [], models: [], accounts: [], plans: [] };

const today = () => localIsoDate(new Date());

const PRESET_TEXT = { 30: "past30", 90: "past90", 180: "past180" } as const satisfies Record<Preset, MessageKey>;

const handlers = wireFilters({ state, load: () => void load(), paintFilters });
const menus = wireMenus({ state, ui, paintFilters, fit: () => fitPopover(ui.filterbar) });

/** The member's own "stage · score", read once for each own page; a score that arrives is drawn at once. */
const ownScore = ownScoreReader(() => paint());

function showMessage(el: HTMLElement, msg: Message | null): void {
  el.hidden = msg === null;
  el.textContent = msg === null ? "" : t(state.lang, msg.key, msg.vars);
}

function availableShown(): Stats["available"] {
  const { shown } = state;
  return shown === null || shown.kind === "notFound" ? NOTHING : shown.stats.available;
}

/** The Filter menu's button and lines, its open list and the chips. */
function paintFilters(): void {
  const memo = rememberFocus([ui.filterControls, ui.chips]);
  const model = { available: availableShown(), filters: state.filters, open: state.open, modelQuery: state.modelQuery, note: state.note };
  ui.filterControls.replaceChildren(renderFilterControls(document, model, state.lang, handlers));
  const chips = renderChips(document, state.filters, state.lang, handlers);
  ui.chips.replaceChildren(...chips);
  ui.chips.hidden = chips.length === 0;
  const chosen = FILTER_KINDS.reduce((n, kind) => n + state.filters[kind].length, 0);
  ui.filterText.textContent = chosen === 0 ? t(state.lang, "filter") : `${t(state.lang, "filter")} · ${chosen}`;
  ui.filterBtn.classList.toggle("on", chosen > 0);
  restoreFocus(memo);
  fitPopover(ui.filterbar);
}

function teamTokensFor(stats: Stats): number | null {
  const { team } = state;
  return team !== null && team.from === stats.from && team.to === stats.to ? team.tokens : null;
}

function paint(): void {
  const { lang } = state;
  applyStaticText(document, lang);
  for (const b of ui.range.querySelectorAll<HTMLElement>("button[data-days]")) {
    b.setAttribute("aria-pressed", String(Number(b.dataset.days) === state.preset));
  }
  for (const b of ui.lang.querySelectorAll<HTMLElement>("button[data-lang]")) {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  }
  ui.periodText.textContent = t(lang, state.preset === null ? "customRange" : PRESET_TEXT[state.preset]);
  ui.sub.textContent = state.from && state.to ? rangeText(state.from, state.to, locale(lang)) : "";
  showMessage(ui.rangeMsg, state.rangeMsg);
  ui.statusText.textContent = state.status?.(lang) ?? "";
  ui.status.hidden = state.status === null;
  frame.paint(state.view, state.chrome);
  ui.stats.hidden = state.view !== "stats" && !(state.view === "waiting" && state.status === null);
  ui.filterbar.hidden = state.view !== "stats";
  ui.pageHead.hidden = state.view !== "stats";
  menus.paint();
  paintFilters();
  const { shown } = state;
  if (shown === null) return;
  // The card changes its own figures when the switch is pressed; the choice is kept here for the next repaint.
  const metricOpts = { metric: state.metric, onMetric: (metric: Metric) => void (state.metric = metric) };
  // A load can finish while someone types in the search box; give them back the box they were typing in.
  const active = document.activeElement as HTMLInputElement | null;
  const typing = active?.id === "member-search" ? ([active.selectionStart, active.selectionEnd] as const) : null;
  switch (shown.kind) {
    case "team":
      ui.pageHead.replaceChildren();
      ui.stats.replaceChildren(renderStats(document, shown.stats, lang, today(), { query: state.query, filters: shown.filters, table: state.members, ...metricOpts }));
      break;
    case "member": {
      const head = renderMemberHead(document, shown.stats, shown.id, lang, today());
      const own = ownScore.of(shown.id);
      if (own !== null) head.append(renderOwnScore(document, lang, own));
      ui.pageHead.replaceChildren(head);
      ui.stats.replaceChildren(
        renderMember(document, shown.stats, shown.id, lang, today(), { filters: shown.filters, teamTokens: teamTokensFor(shown.stats), ...metricOpts }),
      );
      const name = shown.stats.members.find((m) => m.id === shown.id)?.name;
      if (name !== undefined && state.view === "stats") document.title = t(lang, "memberTitle", { name });
      break;
    }
    case "notFound":
      ui.pageHead.replaceChildren(renderBackLink(document, lang));
      ui.stats.replaceChildren(renderNotFound(document, lang));
      break;
  }
  const search = document.getElementById("member-search") as HTMLInputElement | null;
  if (typing && search) {
    search.focus();
    search.setSelectionRange(typing[0], typing[1]);
  }
}

function setBusy(busy: boolean): void {
  ui.stats.classList.toggle("loading", busy);
  ui.stats.setAttribute("aria-busy", String(busy));
}

/** Loads the current range, route and filters. The previous view stays on screen, dimmed, until the answer arrives. */
async function load(): Promise<void> {
  state.request?.abort();
  const request = new AbortController();
  state.request = request;
  const isRetry = retryBusy.begin();
  setBusy(true);
  const route = state.route;
  const filters = state.filters;
  const res = await fetchStats(state.from, state.to, request.signal, route.view === "member" ? route.id : undefined, filters, state.source);
  if (state.request !== request) return; // a newer request took over
  state.request = null;
  setBusy(false);
  switch (res.kind) {
    case "ok": {
      if (route.view === "member") {
        // A member's `available` is only theirs: the selection is shown as it was sent, never pruned against it.
        // A member with nothing for it gets the filtered empty state and its Clear filters action.
        state.query = "";
        state.shown = { kind: "member", id: route.id, stats: res.stats, filters };
        void ownScore.ask(state.chrome, route.id, today());
      } else {
        // On the team view, a selection that no longer exists in this period is dropped. When that empties a
        // list, the answer was narrowed by a filter that is now gone, so ask again.
        const pruned = prune(filters, res.stats.available);
        state.filters = pruned;
        if (anyFilterEmptied(filters, pruned)) {
          void load();
          return;
        }
        state.team = { from: res.stats.from, to: res.stats.to, tokens: availableTotal(res.stats.available) };
        state.shown = { kind: "team", stats: res.stats, filters: pruned };
      }
      state.view = "stats";
      state.status = null;
      break;
    }
    case "notFound":
      state.query = "";
      state.shown = { kind: "notFound" };
      state.view = "stats";
      state.status = null;
      break;
    case "unauthorized":
      // A hosted team's dashboard is never opened with a code.
      return state.source.kind === "hosted" ? start.showPanel("signedOut") : start.showLogin();
    case "noTeam":
      return start.showPanel("noTeam");
    case "busy":
      state.status = retryBusy.answer(res.retryAfterSec, isRetry);
      keepFiltersOfShown();
      break;
    case "network":
      state.status = say("netError");
      keepFiltersOfShown();
      break;
    case "error":
      state.status = say("loadFailed", { error: res.message });
      keepFiltersOfShown();
      break;
    case "aborted":
      return;
  }
  paint();
}

/** After a failed load, the bar and chips go back to the selection the data on screen was loaded with. */
function keepFiltersOfShown(): void {
  const { shown } = state;
  if (shown !== null && shown.kind !== "notFound") state.filters = shown.filters;
}

function selectPreset(days: Preset): void {
  const r = presetRange(days, today());
  state.preset = days;
  state.from = r.from;
  state.to = r.to;
  state.rangeMsg = null;
  ui.from.value = r.from;
  ui.to.value = r.to;
  paint();
  void load();
}

function onCustomRange(): void {
  const from = ui.from.value;
  const to = ui.to.value;
  const check = checkRange(from, to);
  if (check === "invalid") return; // a date field is still empty or half typed
  if (check !== "ok") {
    state.rangeMsg = check === "order" ? { key: "rangeOrder" } : { key: "rangeTooLong", vars: { n: MAX_RANGE_DAYS } };
    paint();
    return;
  }
  state.preset = null;
  state.from = from;
  state.to = to;
  state.rangeMsg = null;
  paint();
  void load();
}

ui.range.addEventListener("click", (e) => {
  const button = (e.target as Element | null)?.closest<HTMLElement>("button[data-days]");
  const days = Number(button?.dataset.days);
  if (!PRESETS.includes(days as Preset)) return;
  selectPreset(days as Preset);
  menus.close(true);
});
ui.from.addEventListener("change", onCustomRange);
ui.to.addEventListener("change", onCustomRange);
ui.lang.addEventListener("click", (e) => {
  const value = (e.target as Element | null)?.closest<HTMLElement>("button[data-lang]")?.dataset.lang;
  if (value !== "en" && value !== "ru") return;
  state.lang = value;
  saveLang(value);
  paint();
});
// Filters the rows already on the page; no request.
ui.stats.addEventListener("input", (e) => {
  const input = e.target as HTMLInputElement | null;
  if (input?.id !== "member-search" || state.shown?.kind !== "team") return;
  state.query = input.value;
  applyMemberSearch(document, ui.stats, state.shown.stats, state.lang, today(), state.query, isActive(state.shown.filters));
});
// "Clear filters" in the empty state.
ui.stats.addEventListener("click", (e) => {
  if ((e.target as Element | null)?.closest?.("#empty-clear")) handlers.clear();
});

// Member links, the back link and the browser's Back arrive here (a reload reads the fragment at start).
// The fragment is parsed into a route, never used as is.
window.addEventListener("hashchange", () => {
  const route = parseRoute(location.hash);
  const same = route.view === state.route.view && (route.view === "team" || (state.route.view === "member" && route.id === state.route.id));
  if (same) return;
  state.route = route;
  void load();
});

const retryBusy = busyRetry(() => void load());
const frame = dashboardFrame(document, { lang: () => state.lang, signedIn: load, leaving: () => start.clearShown() });
const start = dashboardStart(document, state, { paint, ready: () => selectPreset(90), load: () => void load() });
void start.begin();
