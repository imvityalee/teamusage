import type { TrendColumn } from "@teamusage/shared";
import { h } from "../dom.js";
import { count } from "../format.js";
import type { Lang } from "../lang.js";
import { monthLabel } from "./months.js";
import { MEMBER_STAGES, stageClass, stageLabel } from "./stages.js";
import { svgEl } from "./svg.js";
import { tc } from "./strings.js";

/** The trend: six small stacked bars, one a month, in the stage colours and order, with a table as their text alternative. */

/** The tallest column's height in its own units; every column is a share of it, so the bars compare. */
const COLUMN_UNITS = 100;
const COLUMN_WIDTH = 10;

const totalOf = (column: TrendColumn): number => MEMBER_STAGES.reduce((sum, stage) => sum + column.stages[stage], 0);

/** The column's segments from the bottom up, Daily first, each as tall as its people are of the tallest column's. */
function columnBars(doc: Document, column: TrendColumn, tallest: number): SVGElement {
  const bars = svgEl(doc, "svg", { class: "trend-svg", viewBox: `0 0 ${COLUMN_WIDTH} ${COLUMN_UNITS}`, preserveAspectRatio: "none", focusable: "false" });
  let top = COLUMN_UNITS;
  for (const stage of MEMBER_STAGES) {
    const height = (column.stages[stage] / tallest) * COLUMN_UNITS;
    if (height === 0) continue;
    top -= height;
    bars.append(svgEl(doc, "rect", { class: stageClass(stage), "data-stage": stage, x: 0, y: top, width: COLUMN_WIDTH, height }));
  }
  return bars;
}

function screenReaderTable(doc: Document, lang: Lang, trend: readonly TrendColumn[]): HTMLElement {
  const head = h(doc, "tr", {}, h(doc, "th", { scope: "col" }, tc(lang, "monthCol")), ...MEMBER_STAGES.map((stage) => h(doc, "th", { scope: "col" }, stageLabel(lang, stage))));
  const rows = trend.map((c) => h(doc, "tr", {}, h(doc, "th", { scope: "row" }, monthLabel(lang, c.month, true)), ...MEMBER_STAGES.map((stage) => h(doc, "td", {}, count(lang, c.stages[stage])))));
  return h(doc, "table", {}, h(doc, "caption", {}, tc(lang, "trendTitle")), h(doc, "thead", {}, head), h(doc, "tbody", {}, ...rows));
}

/** A column's month and counts in words, as its tooltip: the bar alone is read by its colours. */
function columnTitle(lang: Lang, column: TrendColumn): string {
  const counts = MEMBER_STAGES.map((stage) => `${stageLabel(lang, stage)} ${count(lang, column.stages[stage])}`).join(", ");
  return `${monthLabel(lang, column.month, true)}: ${counts}`;
}

export function trendSection(doc: Document, lang: Lang, trend: readonly TrendColumn[]): HTMLElement {
  const tallest = Math.max(1, ...trend.map(totalOf));
  const columns = trend.map((c) =>
    h(doc, "div", { class: "trend-col", "data-month": c.month, title: columnTitle(lang, c) }, columnBars(doc, c, tallest), h(doc, "span", { class: "trend-label" }, monthLabel(lang, c.month, false))),
  );
  return h(
    doc,
    "section",
    { class: "block trend" },
    h(doc, "h2", {}, tc(lang, "trendTitle")),
    h(doc, "p", { class: "block-note" }, tc(lang, "trendNote")),
    h(doc, "div", { class: "trend-bars", "aria-hidden": "true" }, ...columns),
    h(doc, "div", { class: "sr" }, screenReaderTable(doc, lang, trend)),
  );
}
