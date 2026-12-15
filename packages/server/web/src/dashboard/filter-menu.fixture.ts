import type { Window } from "happy-dom";

/** Helpers for tests that drive the Filter menu by clicks and keys, as a person does (tests only). */

export type FilterKind = "agents" | "models" | "accounts" | "plans";

/** Opens the Filter menu if it is closed, then the list of `kind`. */
export function openFilterList(doc: Document, kind: FilterKind): void {
  const menu = doc.querySelector<HTMLElement>("#filter-menu");
  if (menu?.hidden) doc.querySelector<HTMLElement>("#filter-btn")?.click();
  doc.querySelector<HTMLElement>(`#${kind}-btn`)?.click();
}

/** The checkboxes of `kind`'s list that the search leaves visible. */
export const rowBoxes = (doc: Document, kind: FilterKind): HTMLInputElement[] =>
  [...doc.querySelectorAll<HTMLInputElement>(`#${kind}-pop label.pop-row input`)].filter((b) => !(b.closest("li") as HTMLElement).hidden);

export function tickBox(win: Window, box: HTMLInputElement | undefined): void {
  if (!box) throw new Error("no checkbox");
  box.checked = !box.checked;
  box.dispatchEvent(new win.Event("change", { bubbles: true }) as unknown as Event);
}

/** A keydown on `target`, which is the focused element unless given. */
export const pressKey = (win: Window, doc: Document, k: string, target: EventTarget = doc.activeElement ?? doc.body): boolean =>
  target.dispatchEvent(new win.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }) as unknown as Event);
