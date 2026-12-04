import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { infoDialog } from "./info-dialog.js";
import { tc } from "./strings.js";

/** The sessions disclaimer, one tap away wherever sessions appear: a small button that opens its text (the owner's wording). */
export function sessionsNoteButton(doc: Document, lang: Lang): HTMLButtonElement {
  const button = h(doc, "button", { type: "button", class: "note-btn", "aria-label": tc(lang, "sessionsAbout"), "aria-haspopup": "dialog" }) as HTMLButtonElement;
  button.addEventListener("click", () => infoDialog(doc, lang, { title: tc(lang, "sessionsTitle"), content: [h(doc, "p", {}, tc(lang, "sessionsNote"))], opener: button }));
  return button;
}
