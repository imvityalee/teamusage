import { focusQuietly, isMovingFocus } from "./focus.js";
import type { DashboardState, Menu } from "./state.js";
import type { ui as Ui } from "./ui.js";

/**
 * The two menus of the filter bar, Period and Filter: a button and the panel under it. One is open at a time; Escape
 * closes it and gives focus back to its button; a click or focus outside closes it.
 */

export type MenuDeps = {
  state: DashboardState;
  ui: typeof Ui;
  /** Draws the filter bar again; called when closing the Filter menu also closes its open list. */
  paintFilters: () => void;
  /** Keeps the open panel inside the viewport. */
  fit: () => void;
};

export function wireMenus({ state, ui, paintFilters, fit }: MenuDeps) {
  const parts = {
    period: { button: ui.periodBtn, panel: ui.periodMenu },
    filter: { button: ui.filterBtn, panel: ui.filterMenu },
  } as const satisfies Record<Menu, { button: HTMLElement; panel: HTMLElement }>;
  const kinds = Object.keys(parts) as Menu[];

  function paint(): void {
    for (const kind of kinds) {
      const open = state.menu === kind;
      parts[kind].panel.hidden = !open;
      parts[kind].button.setAttribute("aria-expanded", String(open));
    }
    fit();
  }

  function close(focusButton: boolean): void {
    const kind = state.menu;
    if (kind === null) return;
    state.menu = null;
    // The Filter menu's open list closes with it, so the menu opens on its four lines the next time.
    if (state.open !== null) {
      state.open = null;
      state.note = null;
      state.modelQuery = "";
      paintFilters();
    }
    paint();
    if (focusButton) focusQuietly(parts[kind].button);
  }

  for (const kind of kinds) {
    parts[kind].button.addEventListener("click", (e) => {
      if (state.menu === kind) return close(false);
      close(false);
      state.menu = kind;
      // Enter or Space on the button arrives as a click with no press count: a menu opened from the keyboard appears at once.
      parts[kind].panel.toggleAttribute("data-instant", e.detail === 0);
      paint();
    });
  }

  // An Escape that closed the Filter menu's open list (filter-wiring.ts) has done its work.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || state.menu === null) return;
    e.preventDefault();
    close(true);
  });
  function closeIfOutside(e: Event): void {
    if (state.menu === null || isMovingFocus()) return;
    const target = e.target as Node | null;
    // A target that is no longer in the page was inside a part that was just re-drawn.
    if (!target || !target.isConnected) return;
    if (parts[state.menu].button.parentElement?.contains(target)) return;
    close(false);
  }
  document.addEventListener("click", closeIfOutside);
  document.addEventListener("focusin", closeIfOutside);
  window.addEventListener("resize", fit);

  return { paint, close };
}
