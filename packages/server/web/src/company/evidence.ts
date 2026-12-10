import type { EvidenceDay, MemberEvidence } from "@teamusage/shared";
import { h } from "../dom.js";
import { longDate } from "../format.js";
import { locale, type Lang } from "../lang.js";
import { dayOfTime } from "./people-data.js";
import { dayStrip, daysTable } from "./evidence-days.js";
import { evidenceSum } from "./evidence-sum.js";
import { tc } from "./strings.js";
import { scrollRegion } from "./scroll-region.js";

/**
 * A person's evidence: the score as a sum, the 28 days as a strip and a table, and the completeness line. It is a block
 * of its own for the asker's own evidence, and the content of a dialog for another person's.
 */

/** What the completeness line says besides the standing note. `lastSyncAt` and `version` are left out when the answer does not carry them. */
export type EvidenceCompleteness = { sentWorkCounts: boolean; lastSyncAt?: string | null; version?: string | null };

/** The work counts are null on every day while the person has sent none. */
export const sentWorkCountsIn = (days: readonly EvidenceDay[]): boolean => days.some((d) => d.sessions !== null || d.fileEdits !== null || d.linesAdded !== null);

function completenessLine(doc: Document, lang: Lang, c: EvidenceCompleteness): HTMLElement {
  const parts: string[] = [];
  if (c.lastSyncAt !== undefined) parts.push(c.lastSyncAt === null ? tc(lang, "neverSynced") : tc(lang, "syncedOn", { date: longDate(dayOfTime(c.lastSyncAt), locale(lang)) }));
  parts.push(tc(lang, c.sentWorkCounts ? "workSent" : "workNotSent"));
  if (c.version !== undefined && c.version !== null) parts.push(tc(lang, "pluginVersion", { version: c.version }));
  return h(doc, "div", { class: "completeness" }, h(doc, "p", {}, parts.join(" · ")), h(doc, "p", { class: "small" }, tc(lang, "completenessNote")));
}

export function evidenceBody(doc: Document, lang: Lang, evidence: MemberEvidence, completeness: EvidenceCompleteness): HTMLElement {
  const days = evidence.days.length === 0 ? [] : [h(doc, "h3", {}, tc(lang, "daysTitle")), dayStrip(doc, lang, evidence.days), scrollRegion(doc, tc(lang, "daysTitle"), daysTable(doc, lang, evidence.days))];
  return h(doc, "div", { class: "evidence" }, ...evidenceSum(doc, lang, evidence), ...days, completenessLine(doc, lang, completeness));
}

/** The asker's own evidence, which came with the answer: its completeness is read from its days. */
export function ownEvidence(doc: Document, lang: Lang, evidence: MemberEvidence): HTMLElement {
  const body = evidenceBody(doc, lang, evidence, { sentWorkCounts: sentWorkCountsIn(evidence.days) });
  return h(doc, "section", { class: "block own-evidence" }, h(doc, "h2", {}, tc(lang, "evidenceTitle")), body);
}
