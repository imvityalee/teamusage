import type { CompanyView } from "@teamusage/shared";
import type { Lang } from "../lang.js";
import { csvText, type Cell, type Separator } from "./csv.js";
import { reportRules } from "./counting-rules.js";
import { groupRows, peopleRows, summaryRows } from "./report-sections.js";
import { tc } from "./strings.js";

/**
 * The report file, written in the browser from the answer the page already holds: the date, the formula's version, the
 * accounts counted and the rules, then the summary and the groups the answer holds and, only when it holds `people`
 * (names are shown), the people rows. An answer without people gives a file without a name of a person.
 */

function reportRowsOf(lang: Lang, teamName: string, view: CompanyView): Cell[][] {
  const accounts = tc(lang, view.scoreAccounts === "company" ? "accountsCompany" : "accountsAll");
  return [
    [tc(lang, "reportTitle")],
    [tc(lang, "reportTeam"), teamName],
    [tc(lang, "reportDate"), view.to],
    [tc(lang, "reportVersion"), view.scoreVersion],
    [tc(lang, "reportAccounts"), accounts],
    [],
    [tc(lang, "reportRules")],
    ...reportRules(lang).map((rule) => [rule]),
    ...summaryRows(lang, view),
    ...groupRows(lang, view),
    ...peopleRows(lang, view),
  ];
}

/** Excel with Russian regional settings splits cells at a semicolon, so a Russian file is joined with one. */
const separatorOf = (lang: Lang): Separator => (lang === "ru" ? ";" : ",");

export const reportCsv = (lang: Lang, teamName: string, view: CompanyView): string => csvText(reportRowsOf(lang, teamName, view), separatorOf(lang));
