import { h } from "../dom.js";

/**
 * A table that may be wider than the page, in a scroller a keyboard can reach (Tab, then the arrow keys) and a screen
 * reader names: `label` is the title of the block it is in.
 */
export const scrollRegion = (doc: Document, label: string, table: HTMLElement): HTMLElement =>
  h(doc, "div", { class: "scroll", tabindex: "0", role: "region", "aria-label": label }, table);
