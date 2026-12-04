import type { CompanyView } from "@teamusage/shared";
import type { Lang } from "../lang.js";
import { namesOff } from "./address.js";
import { isEmptyTeam } from "./body.js";
import { countingButton } from "./counting-dialog.js";
import { namesSwitch } from "./names-switch.js";
import { reportButton } from "./report-button.js";

/**
 * The three tools beside the team's name, in the slots of company.html: "How this is counted", "Download the report" and the
 * names switch. The slots are static, so each repaint puts the tools in again, in the page's language.
 */

const slot = (doc: Document, id: string): HTMLElement => doc.getElementById(id) as HTMLElement;

/**
 * Whether the person can use the names switch: the answer holds people, or they arrived with names off and are a name viewer
 * (the answer then holds the two counts of attention) who may want them back. Anyone else would reload into the same page.
 */
const hasNamesChoice = (view: CompanyView, search: string): boolean => view.people !== undefined || (namesOff(search) && view.attentionCounts !== undefined);

/** The report holds the summary, so an answer with no tile and a team with nobody in it have none. */
const hasReport = (view: CompanyView): boolean => view.tiles !== undefined && !isEmptyTeam(view);

export function paintTools(doc: Document, lang: Lang, o: { teamName: string; view: CompanyView; search: string }): void {
  const { teamName, view, search } = o;
  slot(doc, "howto-slot").replaceChildren(countingButton(doc, lang, view.scoreAccounts));
  slot(doc, "report-slot").replaceChildren(...(hasReport(view) ? [reportButton(doc, lang, teamName, view)] : []));
  slot(doc, "names-slot").replaceChildren(...(hasNamesChoice(view, search) ? [namesSwitch(doc, lang, namesOff(search))] : []));
}
