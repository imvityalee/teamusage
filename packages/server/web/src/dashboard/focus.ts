/** Keeping the keyboard focus where it was across a repaint of a part of the page. */

/** Which button or field had focus inside a re-drawn area, so the same one gets it back. */
export type FocusMemo = { zone: HTMLElement; index: number; id: string; selection: [number | null, number | null] | null } | null;
const FOCUSABLE = "button, input";

export function rememberFocus(zones: HTMLElement[]): FocusMemo {
  const active = document.activeElement as HTMLElement | null;
  if (!active) return null;
  const zone = zones.find((z) => z.contains(active));
  if (!zone) return null;
  const input = active as HTMLInputElement;
  return {
    zone,
    index: [...zone.querySelectorAll(FOCUSABLE)].indexOf(active),
    id: active.id,
    selection: active.tagName === "INPUT" && input.type === "search" ? [input.selectionStart, input.selectionEnd] : null,
  };
}

/** True while the page itself moves focus, so that move is not taken for the user leaving a popover. */
let movingFocus = false;
export const isMovingFocus = (): boolean => movingFocus;

export function focusQuietly(el: HTMLElement | null | undefined): void {
  if (!el) return;
  movingFocus = true;
  try {
    el.focus();
  } finally {
    movingFocus = false;
  }
}

export function restoreFocus(memo: FocusMemo): void {
  if (memo === null) return;
  const all = [...memo.zone.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const target = (memo.id ? document.getElementById(memo.id) : null) ?? all[Math.min(memo.index, all.length - 1)] ?? document.getElementById("agents-btn");
  if (!target) return;
  focusQuietly(target);
  if (memo.selection && target instanceof HTMLInputElement) target.setSelectionRange(memo.selection[0], memo.selection[1]);
}
