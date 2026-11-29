import type { Lang } from "../lang.js";
import { legalLine } from "./legal-line.js";
import type { Table } from "./i18n.js";

/** The names of the two pages a person agrees to, in the accusative that the agreement sentences of the pages need. */
export const agreeLabels: Table<"terms" | "privacy"> = {
  en: { terms: "Terms of service", privacy: "Privacy policy" },
  ru: { terms: "Условия использования", privacy: "Политику конфиденциальности" },
};

/** A page's agreement `sentence` (already in `lang`), with `{terms}` and `{privacy}` as links labelled in `lang`. */
export function agreeLine(doc: Document, lang: Lang, sentence: string): HTMLElement {
  return legalLine(doc, sentence, agreeLabels[lang]);
}
