import type { CompanyView } from "@teamusage/shared";
import { longDate } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { tc } from "./strings.js";

/** The title row's text, written into the elements of company.html: the team's name, the page's date and the accounts counted. */

const byId = (doc: Document, id: string): HTMLElement => doc.getElementById(id) as HTMLElement;

export function paintTitleRow(doc: Document, lang: Lang, teamName: string, view: Pick<CompanyView, "to" | "scoreAccounts">): void {
  byId(doc, "team-title").textContent = teamName;
  byId(doc, "company-window").textContent = tc(lang, "window", { date: longDate(view.to, locale(lang)) });
  byId(doc, "company-accounts").textContent = tc(lang, view.scoreAccounts === "company" ? "accountsCompany" : "accountsAll");
}
