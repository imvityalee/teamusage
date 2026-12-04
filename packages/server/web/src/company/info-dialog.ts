import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { dialogActions, openDialog, type Dialog } from "../site/dialog.js";
import { tc } from "./strings.js";

/** A dialog that only reads: a title, its content and one Close button. Focus goes back to `opener`; `onClose` runs once. */
export function infoDialog(doc: Document, lang: Lang, o: { title: string; content: Node[]; opener: HTMLElement | null; onClose?(): void }): Dialog {
  const close = h(doc, "button", { type: "button", class: "btn quiet compact", "data-action": "close" }, tc(lang, "close"));
  const dialog = openDialog(doc, { title: o.title, content: [...o.content, dialogActions(doc, close)], opener: o.opener, onClose: o.onClose });
  close.addEventListener("click", () => dialog.close());
  return dialog;
}
