import { fitPopover, FILTER_TEXT, type FilterBarHandlers } from "../filterbar.js";
import { equalFilters, LIMITS, NO_FILTERS, toggleAgent, toggleKey, toggleModel, type FilterKind, type Filters, type Toggled } from "../filters.js";
import { focusQuietly, isMovingFocus } from "./focus.js";
import type { DashboardState } from "./state.js";
import type { ui as Ui } from "./ui.js";

/** The filter bar's events: what a press on a filter, a chip or the popover's edges does to the state, and the requests and repaints that follow. */

export type FilterWiringDeps = {
  state: DashboardState;
  ui: typeof Ui;
  /** Loads the current range, route and filters. */
  load: () => void;
  paintFilters: () => void;
};

export function wireFilters({ state, ui, load, paintFilters }: FilterWiringDeps): FilterBarHandlers {
  /** A new filter applies at once: one request, with the usual abort of the one before. */
  function setFilters(next: Filters): void {
    state.note = null;
    if (equalFilters(next, state.filters)) {
      paintFilters();
      return;
    }
    state.filters = next;
    paintFilters();
    load();
  }

  function applyToggle(result: Toggled, kind: FilterKind): void {
    if (result.limited) {
      state.note = { key: FILTER_TEXT[kind].limit, vars: { n: LIMITS[kind] } };
      paintFilters();
      return;
    }
    setFilters(result.filters);
  }

  function closePopover(focusButton: boolean): void {
    const kind = state.open;
    if (kind === null) return;
    state.open = null;
    state.note = null;
    state.modelQuery = "";
    paintFilters();
    if (focusButton) focusQuietly(document.getElementById(`${kind}-btn`));
  }

  const handlers: FilterBarHandlers = {
    toggleOpen(kind) {
      if (state.open === kind) {
        closePopover(false);
        return;
      }
      state.open = kind;
      state.note = null;
      state.modelQuery = "";
      paintFilters();
      // Focus stays on the button that opened it; Tab then moves into the popover.
      focusQuietly(document.getElementById(`${kind}-btn`));
    },
    toggleAgent: (id) => applyToggle(toggleAgent(state.filters, id), "agents"),
    toggleModel: (ref) => applyToggle(toggleModel(state.filters, ref), "models"),
    toggleKey: (kind, key) => applyToggle(toggleKey(state.filters, kind, key), kind),
    showAll: (kind) => setFilters({ ...state.filters, [kind]: [] }),
    modelQuery: (query) => {
      state.modelQuery = query;
    },
    clear: () => {
      state.open = null;
      state.modelQuery = "";
      setFilters(NO_FILTERS);
    },
  };

  // Popovers: Escape closes and gives focus back to the button; a click or focus outside closes.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || state.open === null) return;
    e.preventDefault();
    closePopover(true);
  });
  function closeIfOutside(e: Event): void {
    if (state.open === null || isMovingFocus()) return;
    const target = e.target as Node | null;
    // A target that is no longer in the page was inside a part that was just re-drawn.
    if (!target || !target.isConnected) return;
    const wrapper = document.getElementById(`${state.open}-btn`)?.parentElement;
    if (wrapper?.contains(target)) return;
    closePopover(false);
  }
  document.addEventListener("click", closeIfOutside);
  document.addEventListener("focusin", closeIfOutside);
  window.addEventListener("resize", () => fitPopover(ui.filterControls));
  return handlers;
}
