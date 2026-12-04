import type { MemberEvidence } from "@teamusage/shared";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { stageLabel } from "./stages.js";
import { tc } from "./strings.js";

/** The score as a sum an auditor can add up: the three parts to two decimals, their sum, and the one rounding that gives the score. */

const points = (n: number): string => n.toFixed(2);

function row(doc: Document, label: string, value: string, total = false): HTMLElement {
  return h(doc, "tr", total ? { class: "sum-row" } : {}, h(doc, "th", { scope: "row", class: "l" }, label), h(doc, "td", { class: "num" }, value));
}

export function evidenceSum(doc: Document, lang: Lang, evidence: MemberEvidence): HTMLElement[] {
  const { regularity, consistency, depth } = evidence.parts;
  const activeDays = evidence.days.filter((day) => day.active).length;
  const head = tc(lang, "evidenceHead", { stage: stageLabel(lang, evidence.stage), score: evidence.score, version: evidence.version });
  const heads = (["colPart", "colPoints"] as const).map((key) => h(doc, "th", { scope: "col", class: key === "colPart" ? "l" : "" }, tc(lang, key)));
  const rows = [
    row(doc, tc(lang, "partRegularity"), points(regularity)),
    row(doc, tc(lang, "partConsistency"), points(consistency)),
    row(doc, tc(lang, "partDepth"), points(depth)),
    row(doc, tc(lang, "partSum"), points(regularity + consistency + depth), true),
    row(doc, tc(lang, "partScore"), String(evidence.score), true),
  ];
  return [
    h(doc, "p", { class: "evidence-head" }, head),
    h(doc, "p", { class: "evidence-active" }, tc(lang, "evidenceActive", { n: activeDays })),
    h(doc, "table", { class: "data-table evidence-sum" }, h(doc, "thead", {}, h(doc, "tr", {}, ...heads)), h(doc, "tbody", {}, ...rows)),
  ];
}
