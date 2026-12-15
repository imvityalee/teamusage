import type { Stats } from "@teamusage/shared";
import { agentIcon, agentName, OTHER_SERIES, otherAgentsIcon, SERIES } from "../agents.js";
import { buckets, seriesTotals, seriesValues, shortTick, type Bucket, type Metric } from "../chart.js";
import { CHART_LEFT, drawChart, type Drawn } from "../chart-draw.js";
import { h } from "../dom.js";
import { compact, full, longDate, rangeText, shortDate, usd } from "../format.js";
import { locale, t, type Lang, type MessageKey } from "../i18n.js";

/**
 * The card at the top of the statistics: one large figure, the Tokens / Cost switch, the agents with their figures,
 * and the chart. Pointing at a bar, or reaching it with the arrow keys, turns the figure and the agents' figures into
 * that bar's. Every value goes in as a text node.
 */

export interface HeadlineOptions {
  metric: Metric;
  /** Told when the switch changes, so the next repaint of the page keeps the choice. */
  onMetric: (metric: Metric) => void;
  /** An agent, model, account or plan filter is on. */
  filtered: boolean;
  /** The parts of the line under the tokens figure, already in the page's language. */
  tokensSub: string[];
}

/** One metric, ready to show: its name, its total and how its numbers are written. */
interface MetricView {
  name: MessageKey;
  alt: MessageKey;
  total: number;
  fmt: (n: number) => string;
  tick: (n: number) => string;
  sub: string[];
  /** The exact figure, as a hint on the rounded one; empty when the figure is already exact. */
  hint: string;
}

/** The width the chart is drawn at before the page has laid it out. */
const UNMEASURED_WIDTH = 900;
const SEPARATOR = " · ";

const costTick = (n: number): string => `$${shortTick(n)}`;

function metricView(metric: Metric, stats: Stats, lang: Lang, opts: HeadlineOptions): MetricView {
  const days = Math.max(1, stats.daily.length);
  if (metric === "cost") {
    const cost = stats.totals.costUsd;
    return {
      name: opts.filtered ? "cardCostFiltered" : "cardCost", alt: "chartAltCost", total: cost, fmt: usd, tick: costTick,
      sub: [t(lang, "perDay", { n: usd(cost / days) }), t(lang, "apiPrices")], hint: "",
    };
  }
  const tokens = stats.totals.tokens;
  return {
    name: opts.filtered ? "cardTokensFiltered" : "cardTokens", alt: "chartAlt", total: tokens, fmt: compact, tick: shortTick,
    sub: opts.tokensSub, hint: compact(tokens) === full(tokens) ? "" : full(tokens),
  };
}

/** "Nov 18, 2026" for a day's bar, "Nov 3 – Nov 9" for a week's. */
function barTitle(b: Bucket, loc: string): string {
  return b.first === b.last ? longDate(b.first, loc) : `${shortDate(b.first, loc)} – ${shortDate(b.last, loc)}`;
}

function metricSwitch(doc: Document, lang: Lang, current: Metric, choose: (metric: Metric) => void): HTMLElement {
  const button = (metric: Metric, key: MessageKey): HTMLElement => {
    const b = h(doc, "button", { type: "button", "data-metric": metric, "aria-pressed": String(metric === current) }, t(lang, key));
    b.addEventListener("click", () => choose(metric));
    return b;
  };
  return h(doc, "div", { class: "seg metric", role: "group", "aria-label": t(lang, "chartShows") }, button("tokens", "metricTokens"), button("cost", "metricCost"));
}

export function headlineCard(doc: Document, stats: Stats, lang: Lang, opts: HeadlineOptions): HTMLElement {
  const loc = locale(lang);
  const data = buckets(stats.daily);
  const names = [...SERIES.map(agentName), t(lang, "otherAgents")];
  const range = rangeText(stats.from, stats.to, loc);

  const label = h(doc, "p", { class: "hl-k", id: "headline-label" });
  const figure = h(doc, "p", { class: "hl-v", id: "headline-figure" });
  const sub = h(doc, "p", { class: "hl-s" });
  const legend = h(doc, "div", { class: "legend" });
  const host = h(doc, "div", { class: "chart", tabindex: "0", role: "group", "aria-label": t(lang, "chartKeys") });
  const spoken = h(doc, "p", { class: "sr", "aria-live": "polite" });

  let metric = opts.metric;
  let mv = metricView(metric, stats, lang, opts);
  let values = seriesValues(data, metric);
  let totals = seriesTotals(values);
  let widths = totals.map((_, k) => longest(k));
  let drawn: Drawn | null = null;
  let width = 0;
  let on: number | null = null;

  const barSum = (i: number): number => (values[i] ?? []).reduce((a, b) => a + b, 0);

  /** The figure, its label and the agents' figures: the whole period's, or bar `i`'s. */
  function show(i: number | null): void {
    const bucket = i === null ? undefined : data[i];
    // The dates stay whole: a narrow card breaks the line before them, not inside them.
    label.replaceChildren(`${t(lang, mv.name)}${SEPARATOR}`, h(doc, "span", { class: "hl-when" }, bucket ? barTitle(bucket, loc) : range));
    const text = mv.fmt(i === null ? mv.total : barSum(i));
    figure.textContent = text;
    // The figure's length, for the size that still fits the card (style.css).
    figure.style.setProperty("--chars", String(text.length));
    if (i === null && mv.hint) figure.title = mv.hint;
    else figure.removeAttribute("title");
    const row = i === null ? totals : (values[i] ?? []);
    legend.replaceChildren(...totals.flatMap((total, k) => (total > 0 ? [legendItem(k, mv.fmt(row[k] ?? 0))] : [])));
  }

  /** The longest figure series `k` shows, over the period and on any bar: its place in the legend is that wide. */
  function longest(k: number): number {
    return Math.max(mv.fmt(totals[k] ?? 0).length, ...values.map((row) => mv.fmt(row[k] ?? 0).length));
  }

  /** A series that has anything in the period: its icon, its name and a figure. */
  function legendItem(k: number, value: string): HTMLElement {
    const mark = k === OTHER_SERIES ? otherAgentsIcon(doc) : agentIcon(doc, SERIES[k] as string);
    const n = h(doc, "b", { class: "legend-n" }, value);
    n.style.setProperty("--chars", String(widths[k] ?? value.length));
    return h(doc, "span", {}, mark, h(doc, "span", { class: "legend-name" }, names[k] ?? ""), n);
  }

  function select(i: number | null, speak = false): void {
    if (i === on) return;
    if (on !== null) drawn?.bars[on]?.removeAttribute("data-on");
    on = i;
    if (i !== null) drawn?.bars[i]?.setAttribute("data-on", "");
    drawn?.svg.classList.toggle("picking", i !== null);
    show(i);
    const bucket = i === null ? undefined : data[i];
    spoken.textContent = speak && bucket ? `${barTitle(bucket, loc)}: ${mv.fmt(barSum(i as number))}` : "";
  }

  function draw(): void {
    width = Math.floor(host.clientWidth);
    const alt = t(lang, mv.alt, { from: longDate(stats.from, loc), to: longDate(stats.to, loc), total: metric === "cost" ? usd(mv.total) : full(mv.total) });
    drawn = drawChart(doc, { labels: data.map((b) => shortDate(b.first, loc)), values, tick: mv.tick, ariaLabel: alt }, width || UNMEASURED_WIDTH);
    host.replaceChildren(drawn.svg);
    on = null;
    show(null);
  }

  function choose(next: Metric): void {
    if (next === metric) return;
    metric = next;
    mv = metricView(metric, stats, lang, opts);
    values = seriesValues(data, metric);
    totals = seriesTotals(values);
    widths = totals.map((_, k) => longest(k));
    sub.textContent = mv.sub.join(SEPARATOR);
    for (const b of switcher.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.getAttribute("data-metric") === metric));
    draw();
    opts.onMetric(metric);
  }

  const switcher = metricSwitch(doc, lang, metric, choose);
  sub.textContent = mv.sub.join(SEPARATOR);
  draw();

  /** The bar whose column is under the pointer, or null beside the bars. */
  function barAt(e: PointerEvent): number | null {
    if (drawn === null || data.length === 0) return null;
    const i = Math.floor((e.clientX - host.getBoundingClientRect().left - CHART_LEFT) / drawn.barWidth);
    return i >= 0 && i < data.length ? i : null;
  }
  host.addEventListener("pointermove", (e) => select(barAt(e)));
  host.addEventListener("pointerdown", (e) => select(barAt(e)));
  // A finger that lifts leaves its bar chosen, until a touch elsewhere; a mouse that leaves clears it.
  host.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") select(null);
  });
  host.addEventListener("blur", () => select(null));
  host.addEventListener("keydown", (e) => {
    const last = data.length - 1;
    if (last < 0) return;
    const target: Record<string, number | null> = {
      ArrowLeft: on === null ? last : Math.max(0, on - 1),
      ArrowRight: on === null ? 0 : Math.min(last, on + 1),
      Home: 0,
      End: last,
      Escape: null,
    };
    // Escape with no bar chosen is left to the page.
    if (!Object.hasOwn(target, e.key) || (e.key === "Escape" && on === null)) return;
    e.preventDefault();
    select(target[e.key] ?? null, true);
  });

  // The chart is drawn at its real width, so its text is never scaled; it is drawn again when that width changes.
  const Observer = doc.defaultView?.ResizeObserver;
  if (Observer) {
    const observer = new Observer(() => {
      // A repaint of the page replaces the card: the one taken out stops watching.
      if (!host.isConnected) return observer.disconnect();
      const now = Math.floor(host.clientWidth);
      if (now > 0 && now !== width) draw();
    });
    observer.observe(host);
  }

  return h(
    doc,
    "section",
    { class: "panel headline", "aria-labelledby": "headline-label" },
    h(doc, "div", { class: "hl-head" }, h(doc, "div", { class: "hl-figure" }, label, figure, sub), switcher),
    legend,
    host,
    spoken,
  );
}
