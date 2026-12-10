import type { GroupCounts } from "@teamusage/shared";
import { h } from "../dom.js";
import { count, longDate, NO_VALUE } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { medianText } from "./median.js";
import { segmentBar } from "./stage-bar.js";
import { STAGE_ORDER, stageLabel, withNotConnected } from "./stages.js";
import { tc } from "./strings.js";
import { scrollRegion } from "./scroll-region.js";

/** Groups: a table with the people (connected of headcount), a small stage bar and the median score. */

function nameOf(lang: Lang, group: GroupCounts): string {
  if (group.merged) return tc(lang, "mergedName");
  return group.name ?? tc(lang, "noGroup");
}

function peopleCell(doc: Document, lang: Lang, group: GroupCounts): HTMLElement {
  const people = group.headcount === null ? count(lang, group.connected) : tc(lang, "ofHeadcount", { n: count(lang, group.connected), m: count(lang, group.headcount) });
  const cell = h(doc, "td", {}, h(doc, "span", { class: "cell-text" }, people));
  if (group.headcount !== null && group.headcountAt !== null) cell.append(h(doc, "span", { class: "headcount-at" }, tc(lang, "headcountAt", { date: longDate(group.headcountAt.slice(0, 10), locale(lang)) })));
  return cell;
}

/** The small bar, and the same counts in words: for a screen reader, and as the cell's tooltip for anyone who cannot tell the colours apart. */
function stagesCell(doc: Document, lang: Lang, group: GroupCounts): HTMLElement {
  const counts = withNotConnected(group.stages, group.notConnected ?? 0);
  const words = STAGE_ORDER.map((stage) => `${stageLabel(lang, stage)} ${count(lang, counts[stage])}`).join(", ");
  return h(doc, "td", { title: words }, segmentBar(doc, counts, "thin"), h(doc, "span", { class: "sr cell-text" }, words));
}

function row(doc: Document, lang: Lang, group: GroupCounts): HTMLElement {
  const score = group.medianScore === null ? NO_VALUE : medianText(lang, group.medianScore);
  return h(
    doc,
    "tr",
    { "data-group": String(group.groupId ?? (group.merged ? "merged" : "none")) },
    h(doc, "th", { scope: "row" }, h(doc, "span", { class: "cell-text" }, nameOf(lang, group))),
    peopleCell(doc, lang, group),
    stagesCell(doc, lang, group),
    h(doc, "td", { class: "num" }, h(doc, "span", { class: "cell-text" }, score)),
  );
}

/** The section of the groups the answer holds, full or merged; null when there is none. A merged answer says so in one line. */
export function groupsSection(doc: Document, lang: Lang, groups: readonly GroupCounts[]): HTMLElement | null {
  if (groups.length === 0) return null;
  const heads = (["colGroup", "colPeople", "colStages", "colMedian"] as const).map((key) => h(doc, "th", { scope: "col" }, tc(lang, key)));
  const table = h(doc, "table", { class: "groups-table", "aria-label": tc(lang, "groupsTitle") }, h(doc, "thead", {}, h(doc, "tr", {}, ...heads)), h(doc, "tbody", {}, ...groups.map((g) => row(doc, lang, g))));
  const section = h(doc, "section", { class: "block groups" }, h(doc, "h2", {}, tc(lang, "groupsTitle")), scrollRegion(doc, tc(lang, "groupsTitle"), table));
  if (groups.some((g) => g.merged)) section.append(h(doc, "p", { class: "block-note groups-merged" }, tc(lang, "groupsMerged")));
  return section;
}
