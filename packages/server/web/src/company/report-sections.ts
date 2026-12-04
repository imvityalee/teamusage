import type { CompanyView, GroupCounts, PersonRow } from "@teamusage/shared";
import { percentOf } from "../format.js";
import type { Lang } from "../lang.js";
import type { Cell } from "./csv.js";
import { clientOf, groupNames, groupOf, plansText } from "./people-data.js";
import { STAGE_ORDER, MEMBER_STAGES, stageLabel } from "./stages.js";
import { tc, type CompanyKey } from "./strings.js";

/** The parts of the report file after its rules: each is a blank row, its title and its rows, or nothing when the answer does not hold it. */

/** The stages, then each figure of the tiles the answer holds. */
export function summaryRows(lang: Lang, view: CompanyView): Cell[][] {
  const { tiles, stages } = view;
  if (tiles === undefined && stages === undefined) return [];
  const t = (key: CompanyKey): string => tc(lang, key);
  const rows: Cell[][] = stages === undefined ? [] : STAGE_ORDER.map((stage) => [stageLabel(lang, stage), stages[stage]]);
  if (tiles !== undefined) {
    rows.push([t("reportConnected"), tiles.connected]);
    if (tiles.coverage !== null) rows.push([`${t("tileCoverage")} (%)`, percentOf(tiles.coverage)]);
    rows.push([t("tileActive"), tiles.activePeople]);
    if (tiles.medianScore !== null) rows.push([t("tileMedian"), medianCell(lang, tiles.medianScore)]);
    rows.push([t("tileTokens"), tiles.tokens]);
    if (tiles.work !== null && tiles.work.senders > 0) rows.push([t("tileLines"), tiles.work.linesAdded], [t("colLinesExisting"), tiles.work.linesAddedExisting]);
    if (tiles.engagedShare !== null) rows.push([`${t("tileEngaged")} (%)`, percentOf(tiles.engagedShare)]);
  }
  return [[], [t("reportSummary")], ...rows];
}

/** A median for a spreadsheet: a half takes the decimal sign Excel reads in the file's language (a comma in Russian, whose cells are cut at a semicolon); a whole score stays a number. */
const medianCell = (lang: Lang, median: number | null): Cell => (median === null || Number.isInteger(median) || lang !== "ru" ? median : String(median).replace(".", ","));

const groupLabel = (lang: Lang, group: GroupCounts): string => (group.merged ? tc(lang, "mergedName") : (group.name ?? tc(lang, "noGroup")));

/** One row for each group the answer holds, without work counts. */
export function groupRows(lang: Lang, view: CompanyView): Cell[][] {
  if (view.groups === undefined || view.groups.length === 0) return [];
  const head = [tc(lang, "colGroup"), tc(lang, "reportConnected"), tc(lang, "reportHeadcount"), ...STAGE_ORDER.map((stage) => stageLabel(lang, stage)), tc(lang, "colMedian")];
  const rows = view.groups.map((g): Cell[] => [groupLabel(lang, g), g.connected, g.headcount, ...MEMBER_STAGES.map((stage) => g.stages[stage]), g.notConnected, medianCell(lang, g.medianScore)]);
  return [[], [tc(lang, "reportGroups")], head, ...rows];
}

function personRow(lang: Lang, view: CompanyView, groups: ReadonlyMap<number, string>, p: PersonRow): Cell[] {
  const { completeness } = p;
  return [
    p.name, groupOf(p, groups), plansText(lang, p), stageLabel(lang, p.stage), p.score, p.isNew ? tc(lang, "newMark") : null, p.activeDays, p.engagedDays, p.fileEdits, p.sessions,
    p.lastActiveDay, completeness.lastSyncAt, tc(lang, completeness.sentWorkCounts ? "yes" : "no"), clientOf(view.clients, p.memberId)?.version ?? null,
    completeness.unlabelledShare === null ? null : percentOf(completeness.unlabelledShare),
  ];
}

/** One row for each person, in the answer's order; only an answer that holds `people` has any. */
export function peopleRows(lang: Lang, view: CompanyView): Cell[][] {
  if (view.people === undefined) return [];
  const t = (key: CompanyKey): string => tc(lang, key);
  const head = [
    t("colName"), t("colGroup"), t("reportPlans"), t("stageCol"), t("colScore"), t("newMark"), t("colActiveDays"), t("colEngagedDays"), t("colFileEdits"), t("colSessions"),
    t("colLastActive"), t("colLastSync"), t("workSent"), t("reportPluginVersion"), t("reportUnlabelled"),
  ];
  const groups = groupNames(view);
  return [[], [t("peopleTitle")], head, ...view.people.map((p) => personRow(lang, view, groups, p))];
}
