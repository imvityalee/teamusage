import type { StageCounts } from "@teamusage/shared";
import { h } from "../dom.js";
import { count } from "../format.js";
import type { Lang } from "../lang.js";
import { STAGE_ORDER, stageClass, stageLabel } from "./stages.js";
import { svgEl } from "./svg.js";
import { tc } from "./strings.js";

/** The bar of the five stages and its section: the bar, a legend that carries the counts, and the same numbers as a table for a screen reader. */

/** The bar's width in its own units; the segments split it in proportion to their counts. */
const BAR_UNITS = 1000;
const BAR_HEIGHT = 10;

/**
 * One bar in as many segments as there are stages with people, in the one stage order; a stage of 0 draws nothing. Its
 * colours come from `company.css` by class, and the 2 px gap between segments is their stroke, which does not scale.
 */
export function segmentBar(doc: Document, counts: StageCounts, size: "wide" | "thin"): SVGElement {
  const total = STAGE_ORDER.reduce((sum, stage) => sum + counts[stage], 0);
  const bar = svgEl(doc, "svg", { class: `stage-bar ${size}`, viewBox: `0 0 ${BAR_UNITS} ${BAR_HEIGHT}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
  let x = 0;
  for (const stage of STAGE_ORDER) {
    if (counts[stage] === 0) continue;
    const width = (counts[stage] / total) * BAR_UNITS;
    bar.append(svgEl(doc, "rect", { class: stageClass(stage), "data-stage": stage, x, y: 0, width, height: BAR_HEIGHT }));
    x += width;
  }
  return bar;
}

function legend(doc: Document, lang: Lang, counts: StageCounts): HTMLElement {
  const items = STAGE_ORDER.map((stage) =>
    h(doc, "li", { "data-stage": stage }, h(doc, "span", { class: `swatch ${stageClass(stage)}` }), h(doc, "span", { class: "legend-name" }, stageLabel(lang, stage)), h(doc, "span", { class: "legend-count" }, count(lang, counts[stage]))),
  );
  return h(doc, "ul", { class: "legend", "aria-hidden": "true" }, ...items);
}

function screenReaderTable(doc: Document, lang: Lang, counts: StageCounts): HTMLElement {
  const rows = STAGE_ORDER.map((stage) => h(doc, "tr", {}, h(doc, "th", { scope: "row" }, stageLabel(lang, stage)), h(doc, "td", {}, count(lang, counts[stage]))));
  return h(
    doc,
    "table",
    {},
    h(doc, "caption", {}, tc(lang, "stagesTitle")),
    h(doc, "thead", {}, h(doc, "tr", {}, h(doc, "th", { scope: "col" }, tc(lang, "stageCol")), h(doc, "th", { scope: "col" }, tc(lang, "peopleCol")))),
    h(doc, "tbody", {}, ...rows),
  );
}

export function stageSection(doc: Document, lang: Lang, counts: StageCounts): HTMLElement {
  return h(doc, "section", { class: "block stages" }, h(doc, "h2", {}, tc(lang, "stagesTitle")), segmentBar(doc, counts, "wide"), legend(doc, lang, counts), h(doc, "div", { class: "sr" }, screenReaderTable(doc, lang, counts)));
}
