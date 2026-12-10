import type { EvidenceDay, MemberEvidence } from "@teamusage/shared";
import { h } from "../dom.js";
import { count, decimal } from "../format.js";
import type { Lang } from "../lang.js";
import { stageLabel } from "./stages.js";
import { tc } from "./strings.js";

/**
 * The score as a sum an auditor can add up: the three parts to at most three decimals (no trailing zeros, so that 50 never
 * reads as «50.000», fifty thousand), their sum, and the one rounding that gives
 * the score. Each part is cut at the third decimal and the sum is the sum of the parts as printed, so the column adds up;
 * only the depth has more decimals than that (regularity is a multiple of 3.125, consistency of 5), so the cut sum is
 * the true sum cut, and it rounds to the score the server gave.
 */

const THOUSANDTHS = 1000;
/** Absorbs the binary error of a product such as 4.999999999 × 1000, which is a whole number of thousandths. */
const EPSILON = 1e-7;

const cutToThousandths = (points: number): number => Math.floor(points * THOUSANDTHS + EPSILON);
const printed = (lang: Lang, thousandths: number): string => decimal(lang, thousandths / THOUSANDTHS, 3, 0);

function row(doc: Document, label: string, value: string, total = false): HTMLElement {
  return h(doc, "tr", total ? { class: "sum-row" } : {}, h(doc, "th", { scope: "row", class: "l" }, label), h(doc, "td", { class: "num" }, value));
}

/** The median of the active days' tokens, as the formula takes it: the middle day, or the mean of the two middle days. */
function medianActiveDay(days: readonly EvidenceDay[]): { tokens: number; mean: boolean } | null {
  const tokens = days.filter((day) => day.active).map((day) => day.scoreTokens).sort((a, b) => a - b);
  if (tokens.length === 0) return null;
  const middle = tokens.length >> 1;
  return tokens.length % 2 === 1 ? { tokens: tokens[middle]!, mean: false } : { tokens: (tokens[middle - 1]! + tokens[middle]!) / 2, mean: true };
}

/** The window's active days and, for a person with any, the median day that the depth reads. */
function inputLines(doc: Document, lang: Lang, days: readonly EvidenceDay[]): HTMLElement[] {
  const lines = [h(doc, "p", { class: "evidence-active" }, tc(lang, "evidenceActive", { n: days.filter((day) => day.active).length, total: days.length }))];
  const median = medianActiveDay(days);
  if (median !== null) lines.push(h(doc, "p", { class: "evidence-median" }, tc(lang, median.mean ? "evidenceMedianMean" : "evidenceMedian", { tokens: count(lang, median.tokens) })));
  return lines;
}

export function evidenceSum(doc: Document, lang: Lang, evidence: MemberEvidence): HTMLElement[] {
  const { regularity, consistency, depth } = evidence.parts;
  const [r, c, d] = [regularity, consistency, depth].map(cutToThousandths) as [number, number, number];
  const head = tc(lang, "evidenceHead", { stage: stageLabel(lang, evidence.stage), score: evidence.score, version: evidence.version });
  const heads = (["colPart", "colPoints"] as const).map((key) => h(doc, "th", { scope: "col", class: key === "colPart" ? "l" : "" }, tc(lang, key)));
  const rows = [
    row(doc, tc(lang, "partRegularity"), printed(lang, r)),
    row(doc, tc(lang, "partConsistency"), printed(lang, c)),
    row(doc, tc(lang, "partDepth"), printed(lang, d)),
    row(doc, tc(lang, "partSum"), printed(lang, r + c + d), true),
    row(doc, tc(lang, "partScore"), String(evidence.score), true),
  ];
  const table = h(doc, "table", { class: "data-table evidence-sum", "aria-label": tc(lang, "evidenceTitle") }, h(doc, "thead", {}, h(doc, "tr", {}, ...heads)), h(doc, "tbody", {}, ...rows));
  return [h(doc, "p", { class: "evidence-head" }, head), ...inputLines(doc, lang, evidence.days), table];
}
