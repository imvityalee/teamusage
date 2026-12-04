import type { CompanyView } from "@teamusage/shared";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { formulaLines, newLine, versionLine, windowIntro } from "./counting-rules.js";
import { infoDialog } from "./info-dialog.js";
import { tc, type CompanyKey } from "./strings.js";

/** "How this is counted": where the numbers come from, what is sent and what never is, which accounts count, the formula, the purpose and what the page cannot see. */

const list = (doc: Document, lines: readonly string[]): HTMLElement => h(doc, "ul", { class: "rule-list" }, ...lines.map((line) => h(doc, "li", {}, line)));
const paragraphs = (doc: Document, lines: readonly string[]): HTMLElement[] => lines.map((line) => h(doc, "p", {}, line));

function section(doc: Document, lang: Lang, title: CompanyKey, ...content: Node[]): HTMLElement {
  return h(doc, "section", { class: "counting-section" }, h(doc, "h3", {}, tc(lang, title)), ...content);
}

function sections(doc: Document, lang: Lang, accounts: CompanyView["scoreAccounts"]): HTMLElement[] {
  const t = (key: CompanyKey): string => tc(lang, key);
  return [
    section(doc, lang, "cSourceTitle", ...paragraphs(doc, [t("cSourceText")])),
    section(doc, lang, "cSentTitle", ...paragraphs(doc, [t("cSentText"), t("cNeverText")])),
    section(doc, lang, "cAccountsTitle", ...paragraphs(doc, [t("cAccountsText"), tc(lang, accounts === "company" ? "accountsCompany" : "accountsAll")])),
    section(doc, lang, "cScoreTitle", ...paragraphs(doc, [windowIntro(lang)]), list(doc, formulaLines(lang)), ...paragraphs(doc, [versionLine(lang), newLine(lang)])),
    section(doc, lang, "cPurposeTitle", ...paragraphs(doc, [t("purpose")])),
    section(doc, lang, "cBlindTitle", list(doc, [t("cBlindApps"), t("cBlindPlugin"), t("seatsUnused"), t("completenessNote")])),
  ];
}

export function countingButton(doc: Document, lang: Lang, accounts: CompanyView["scoreAccounts"]): HTMLButtonElement {
  const button = h(doc, "button", { type: "button", class: "btn quiet compact", "aria-haspopup": "dialog" }, tc(lang, "howTo")) as HTMLButtonElement;
  button.addEventListener("click", () => infoDialog(doc, lang, { title: tc(lang, "howTo"), content: sections(doc, lang, accounts), opener: button }));
  return button;
}
