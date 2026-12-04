import type { CompanySeats, CompanyView } from "@teamusage/shared";
import { agentName } from "../agents.js";
import { h } from "../dom.js";
import { compact, count, percentOf, usd } from "../format.js";
import type { Lang } from "../lang.js";
import { medianText } from "./median.js";
import { monthLabel } from "./months.js";
import { tc } from "./strings.js";

/** The tiles, in the spec's order, each drawn only when the answer holds its figure: a figure that is unknown is no tile, never a 0. */

const MODELS_SHOWN = 3;

type Tile = { key: string; label: string; value?: string; notes: string[] };
type Totals = NonNullable<CompanyView["tiles"]>;
type Maker = (lang: Lang, totals: Totals) => Tile | null;

const percent = (share: number): string => `${percentOf(share)}%`;

const coverage: Maker = (lang, t) =>
  t.coverage === null ? null : { key: "coverage", label: tc(lang, "tileCoverage"), value: percent(t.coverage), notes: [tc(lang, "coverageNote")] };

const active: Maker = (lang, t) => ({ key: "active", label: tc(lang, "tileActive"), value: count(lang, t.activePeople), notes: [tc(lang, "connectedNote", { n: count(lang, t.connected) })] });

const median: Maker = (lang, t) =>
  t.medianScore === null ? null : { key: "median", label: tc(lang, "tileMedian"), value: medianText(lang, t.medianScore), notes: [tc(lang, "medianNote")] };

/** Lines are known only for the people who sent work counts; with nobody who did, the tile is left out. */
const lines: Maker = (lang, t) => {
  const { work } = t;
  if (work === null || work.senders === 0) return null;
  const notes = [
    tc(lang, "linesExisting", { n: count(lang, work.linesAddedExisting) }),
    tc(lang, "linesPeople", { n: count(lang, work.engagedPeople), m: count(lang, work.senders) }),
  ];
  return { key: "lines", label: tc(lang, "tileLines"), value: count(lang, work.linesAdded), notes };
};

const tokens: Maker = (lang, t) => ({
  key: "tokens",
  label: tc(lang, "tileTokens"),
  value: compact(t.tokens, lang),
  notes: t.tokensByAgent.length === 0 ? [] : [t.tokensByAgent.map((a) => `${agentName(a.agent)} ${compact(a.tokens, lang)}`).join(" · ")],
});

const engaged: Maker = (lang, t) =>
  t.engagedShare === null ? null : { key: "engaged", label: tc(lang, "tileEngaged"), value: percent(t.engagedShare), notes: [tc(lang, "engagedNote")] };

/** The largest models by share of the window's tokens, as a fact; the rest are counted. */
const models: Maker = (lang, t) => {
  if (t.modelMix.length === 0) return null;
  const notes = t.modelMix.slice(0, MODELS_SHOWN).map((m) => `${m.model} ${percent(m.share)}`);
  const rest = t.modelMix.length - MODELS_SHOWN;
  if (rest > 0) notes.push(tc(lang, "modelsMore", { n: count(lang, rest) }));
  return { key: "models", label: tc(lang, "tileModels"), notes };
};

/** The month's usage at API prices against what the seats cost: an estimate, and said so. The answer holds `seats` for role holders only. */
function seatsTile(lang: Lang, seats: CompanySeats): Tile {
  const apiCost = seats.plans.reduce((sum, plan) => sum + plan.apiCost, seats.unlabelled?.apiCost ?? 0);
  const priced = seats.plans.filter((plan) => plan.seatCost !== null);
  const seatCost = priced.reduce((sum, plan) => sum + (plan.seatCost ?? 0), 0);
  const month = monthLabel(lang, seats.month, true);
  const notes = [tc(lang, "seatsEstimate")];
  notes.push(priced.length === 0 ? tc(lang, "seatsNoPrice", { month }) : tc(lang, "seatsCost", { month, cost: usd(seatCost) }));
  if (priced.length > 0 && priced.length < seats.plans.length) notes.push(tc(lang, "seatsPartial"));
  return { key: "seats", label: tc(lang, "tileSeats"), value: usd(apiCost), notes };
}

const MAKERS: readonly Maker[] = [coverage, active, median, lines, tokens, engaged, models];

function draw(doc: Document, tile: Tile): HTMLElement {
  const value = tile.value === undefined ? [] : [h(doc, "p", { class: "tile-value" }, tile.value)];
  return h(doc, "li", { class: "tile", "data-tile": tile.key }, h(doc, "p", { class: "tile-label" }, tile.label), ...value, ...tile.notes.map((n) => h(doc, "p", { class: "tile-note" }, n)));
}

/** The list of tiles the answer holds figures for; null when it holds no `tiles`. */
export function tiles(doc: Document, lang: Lang, view: CompanyView): HTMLElement | null {
  const totals = view.tiles;
  if (totals === undefined) return null;
  const made = MAKERS.map((make) => make(lang, totals)).filter((tile): tile is Tile => tile !== null);
  if (view.seats !== undefined) made.push(seatsTile(lang, view.seats));
  return h(doc, "ul", { class: "tiles" }, ...made.map((tile) => draw(doc, tile)));
}
