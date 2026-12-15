import { SERIES_CLASS } from "./agents.js";
import { niceTicks } from "./chart.js";

/**
 * Stacked bars drawn as SVG elements at a given width, one segment per series in the fixed order, so an agent keeps
 * its colour whatever is shown. Segments are separated by a small gap; only the top one is rounded. Every text goes in
 * as textContent; classes come from the fixed SERIES_CLASS list.
 */

export interface ChartModel {
  /** The label under each bar; only as many as fit are drawn. */
  labels: string[];
  /** Bar by series, in SERIES_CLASS order. */
  values: number[][];
  /** How an axis step is written. */
  tick: (n: number) => string;
  ariaLabel: string;
}

export interface Drawn {
  svg: SVGSVGElement;
  /** One group per bar, in order. */
  bars: SVGGElement[];
  /** The width of a bar's column, gaps included. */
  barWidth: number;
}

const CHART_HEIGHT = 240;
/** Where the first bar's column starts: the room of the axis labels. */
export const CHART_LEFT = 48;
const BOTTOM = 24;
const TOP = 10;
const GAP = 2;
const RADIUS = 3;
const MAX_BAR = 56;
/** The room one date label needs under the bars. */
const LABEL_ROOM = 72;

const SVG = "http://www.w3.org/2000/svg";
const num = (n: number): string => String(Math.round(n * 100) / 100);

/** A bar segment with its top corners rounded. */
function roundedTop(x: number, y: number, w: number, h: number): string {
  const r = Math.min(RADIUS, h, w / 2);
  return [
    `M${num(x)} ${num(y + h)}`,
    `V${num(y + r)}`,
    `Q${num(x)} ${num(y)} ${num(x + r)} ${num(y)}`,
    `H${num(x + w - r)}`,
    `Q${num(x + w)} ${num(y)} ${num(x + w)} ${num(y + r)}`,
    `V${num(y + h)}`,
    "Z",
  ].join(" ");
}

export function drawChart(doc: Document, model: ChartModel, width: number): Drawn {
  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) => {
    const node = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const svg = el("svg", { width, height: CHART_HEIGHT, viewBox: `0 0 ${width} ${CHART_HEIGHT}`, role: "img", "aria-label": model.ariaLabel });
  const sums = model.values.map((row) => row.reduce((a, b) => a + b, 0));
  const ticks = niceTicks(Math.max(0, ...sums));
  const top = ticks[ticks.length - 1] || 1;
  const plot = CHART_HEIGHT - BOTTOM - TOP;

  for (const tick of ticks) {
    // Half a pixel down, so a one-pixel line is drawn sharp.
    const y = Math.round(TOP + plot * (1 - tick / top)) + 0.5;
    svg.append(
      el("line", { x1: CHART_LEFT, x2: width, y1: y, y2: y, class: tick === 0 ? "axis" : "grid" }),
      el("text", { x: CHART_LEFT - 8, y: y + 4, "text-anchor": "end" }, model.tick(tick)),
    );
  }

  const count = Math.max(1, model.values.length);
  const barWidth = (width - CHART_LEFT) / count;
  const every = Math.max(1, Math.ceil(count / Math.max(2, Math.floor((width - CHART_LEFT) / LABEL_ROOM))));
  const bars = model.values.map((row, n) => {
    const group = el("g", { class: "bar" });
    const x0 = CHART_LEFT + n * barWidth;
    // The whole column, for the highlight of the bar under the pointer.
    group.append(el("rect", { class: "col", x: num(x0), y: TOP, width: num(barWidth), height: plot }));
    const shown = row.flatMap((v, i) => (v > 0 ? [i] : []));
    // A bar fills most of its column, up to a width: a range of a day or two is not drawn as a slab.
    const w = Math.min(barWidth * 0.72, MAX_BAR);
    const x = x0 + (barWidth - w) / 2;
    let base = CHART_HEIGHT - BOTTOM;
    shown.forEach((i, k) => {
      const segTop = base - ((row[i] ?? 0) / top) * plot;
      // Every segment above the first leaves a gap of the card colour under it.
      const bottom = k === 0 ? base : base - GAP;
      const height = Math.max(0, bottom - segTop);
      const cls = SERIES_CLASS[i] as string;
      if (k === shown.length - 1) group.append(el("path", { d: roundedTop(x, segTop, w, height), class: cls }));
      else group.append(el("rect", { x: num(x), y: num(segTop), width: num(w), height: num(height), class: cls }));
      base = segTop;
    });
    svg.append(group);
    if (n % every === 0) svg.append(el("text", { x: num(x0 + barWidth / 2), y: CHART_HEIGHT - 6, "text-anchor": "middle" }, model.labels[n] ?? ""));
    return group;
  });
  return { svg, bars, barWidth };
}
