import { h } from "../dom.js";

/** The addresses of the two pages a person agrees to. */
const PAGES = { terms: "/terms", privacy: "/privacy" } as const;
type Page = keyof typeof PAGES;

/** `text` split at its markers: the even places hold text, the odd ones the name of a marker. */
const MARKER = /\{(terms|privacy)\}/;

/** A paragraph made of `text`, in which `{terms}` and `{privacy}` are links to /terms and /privacy labelled `terms` and `privacy`; each label sits in a span that carries the focus ring. */
export function legalLine(doc: Document, text: string, labels: Record<Page, string>): HTMLElement {
  const parts = text.split(MARKER).map((part, at) => (at % 2 === 0 ? part : h(doc, "a", { href: PAGES[part as Page] }, h(doc, "span", {}, labels[part as Page]))));
  return h(doc, "p", { class: "small agree" }, ...parts);
}
