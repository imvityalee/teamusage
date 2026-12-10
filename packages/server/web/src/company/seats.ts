import type { CompanySeats, MemberStageCounts } from "@teamusage/shared";
import { planName } from "../accounts.js";
import { h } from "../dom.js";
import { count, NO_VALUE, usd } from "../format.js";
import type { Lang } from "../lang.js";
import { monthLabel } from "./months.js";
import { segmentBar } from "./stage-bar.js";
import { MEMBER_STAGES, stageLabel, withNotConnected } from "./stages.js";
import { tc } from "./strings.js";
import { scrollRegion } from "./scroll-region.js";

/** Seats (role holders): the last full month per plan, with the stages of the people on it, the seat price and the usage at API prices (an estimate). */

type Line = { plan: string; seats: string; stages: MemberStageCounts; price: string; cost: string; api: string };

const money = (amount: number | null): string => (amount === null ? NO_VALUE : usd(amount));

/** The small bar and the same counts in words: for a screen reader, and as the cell's tooltip for anyone who cannot tell the colours apart. */
function stagesCell(doc: Document, lang: Lang, stages: MemberStageCounts): HTMLElement {
  const words = MEMBER_STAGES.map((stage) => `${stageLabel(lang, stage)} ${count(lang, stages[stage])}`).join(", ");
  return h(doc, "td", { title: words }, segmentBar(doc, withNotConnected(stages, 0), "thin"), h(doc, "span", { class: "sr" }, words));
}

function row(doc: Document, lang: Lang, line: Line): HTMLElement {
  return h(
    doc,
    "tr",
    {},
    h(doc, "th", { scope: "row", class: "l" }, line.plan),
    h(doc, "td", { class: "num" }, line.seats),
    stagesCell(doc, lang, line.stages),
    h(doc, "td", { class: "num" }, line.price),
    h(doc, "td", { class: "num" }, line.cost),
    h(doc, "td", { class: "num" }, line.api),
  );
}

function linesOf(lang: Lang, seats: CompanySeats): Line[] {
  const plans = seats.plans.map((p): Line => ({
    plan: planName(p.planKey, lang), seats: count(lang, p.seats), stages: p.stages, price: p.priceSet ? money(p.usdMonth) : tc(lang, "priceNotSet"), cost: money(p.seatCost), api: usd(p.apiCost),
  }));
  const { unlabelled } = seats;
  if (unlabelled === null) return plans;
  return [...plans, { plan: tc(lang, "planUnlabelled"), seats: NO_VALUE, stages: unlabelled.stages, price: NO_VALUE, cost: NO_VALUE, api: usd(unlabelled.apiCost) }];
}

/** The section; null when the month holds no usage at all. */
export function seatsSection(doc: Document, lang: Lang, seats: CompanySeats): HTMLElement | null {
  const lines = linesOf(lang, seats);
  if (lines.length === 0) return null;
  const heads = (["colPlan", "colSeats", "colStages", "colSeatPrice", "colSeatCost", "colApiCost"] as const).map((key) => h(doc, "th", { scope: "col", class: key === "colPlan" ? "l" : "" }, tc(lang, key)));
  const table = h(doc, "table", { class: "data-table seats-table", "aria-label": tc(lang, "seatsTitle") }, h(doc, "thead", {}, h(doc, "tr", {}, ...heads)), h(doc, "tbody", {}, ...lines.map((line) => row(doc, lang, line))));
  return h(
    doc,
    "section",
    { class: "block seats" },
    h(doc, "h2", {}, tc(lang, "seatsTitle")),
    h(doc, "p", { class: "block-note" }, tc(lang, "seatsMonthNote", { month: monthLabel(lang, seats.month, true) })),
    scrollRegion(doc, tc(lang, "seatsTitle"), table),
    h(doc, "p", { class: "block-note seats-unused" }, tc(lang, "seatsUnused")),
  );
}
