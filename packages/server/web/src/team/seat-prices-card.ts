import { h } from "../dom.js";
import { locale, type Lang } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import type { Card, TeamContext } from "./card.js";
import { failureText } from "./failure.js";
import { getSeatPlanKeys, getSeatPrices, isSeatPrice, MAX_SEAT_USD_MONTH, putSeatPrices, type SeatPrice } from "./prices-api.js";
import { priceRow, typedPrices, type PriceRow } from "./seat-price-rows.js";
import { tt } from "./strings.js";

/**
 * The Seat prices card, for the owner: one row for each plan the team's usage names (and each plan that has a price), a price in US
 * dollars a month, saved as the whole list. A refused save is said in the card, and the prices typed stay as they are.
 */
export function seatPricesCard(ctx: TeamContext, today: () => string): Card {
  const { doc } = ctx;
  const lang = (): Lang => ctx.lang();
  const title = h(doc, "h2", { id: "prices-title" });
  const note = h(doc, "p", { class: "card-note" });
  const loading = h(doc, "p", { class: "card-note" });
  const problem = h(doc, "p", { id: "prices-error", class: "notice warn", role: "alert", hidden: "" });
  const retry = h(doc, "button", { type: "button", id: "prices-retry", class: "btn quiet compact", hidden: "" }) as HTMLButtonElement;
  const plansUnknown = h(doc, "p", { class: "card-note", hidden: "" });
  const empty = h(doc, "p", { id: "prices-empty", class: "card-note", hidden: "" });
  const list = h(doc, "div", { class: "price-list" });
  const save = h(doc, "button", { type: "submit", class: "btn primary compact" }) as HTMLButtonElement;
  /** A live region that is always in the document: only its text changes. */
  const saved = h(doc, "p", { id: "prices-saved", class: "card-note", role: "status" });
  const form = h(doc, "form", { class: "price-form", novalidate: "", hidden: "" }, list, saved, h(doc, "div", { class: "group-buttons" }, save));
  const element = h(doc, "section", { id: "prices-card", class: "card", "aria-labelledby": "prices-title" }, title, note, loading, problem, retry, plansUnknown, empty, form);
  let rows: PriceRow[] = [];
  let loaded = false;
  let readFailure: ApiResult<unknown> | null = null;
  let plansRead = true;
  /** What went wrong with the last save: a price typed outside the range (not sent), or the answer. */
  let saveFailure: "range" | ApiResult<unknown> | null = null;
  let saving = false;
  let wasSaved = false;

  function failureLine(failure: "range" | ApiResult<unknown>): string {
    const unreadable = failure !== "range" && !(failure.kind === "refused" && failure.error === "invalid usdMonth");
    return unreadable ? failureText(lang(), failure) : tt(lang(), "priceErr", { max: new Intl.NumberFormat(locale(lang())).format(MAX_SEAT_USD_MONTH) });
  }

  /** Reads the prices and the plans; the plans may fail without the prices, which are then listed alone. */
  async function read(): Promise<void> {
    const team = ctx.team().id;
    const [prices, plans] = await Promise.all([getSeatPrices(team), getSeatPlanKeys(team, today())]);
    if (prices.kind === "unauthorized" || plans.kind === "unauthorized") return ctx.signedOut();
    const list = prices.kind === "ok" ? (prices.value as { prices?: unknown }).prices : null;
    if (!Array.isArray(list) || !list.every(isSeatPrice)) {
      readFailure = prices.kind === "ok" ? { kind: "failed" } : prices;
    } else {
      readFailure = null;
      plansRead = plans.kind === "ok";
      showRows(list, plans.kind === "ok" ? plans.value : []);
      loaded = true;
    }
    paint();
  }

  /** The rows: the plans the usage names, then each other plan that has a price. */
  function showRows(prices: SeatPrice[], named: string[]): void {
    const byPlan = new Map(prices.map((price) => [price.planKey, price.usdMonth]));
    const keys = [...new Set([...named, ...prices.map((price) => price.planKey)])];
    rows = keys.map((key) => priceRow(doc, lang(), key, byPlan.get(key)));
    list.replaceChildren(...rows.map((row) => row.element));
  }

  async function submit(): Promise<void> {
    if (saving) return;
    const prices = typedPrices(rows);
    wasSaved = false;
    if (prices === "invalid") {
      saveFailure = "range";
      return paint();
    }
    saving = true;
    saveFailure = null;
    paint();
    const result = await putSeatPrices(ctx.team().id, prices);
    saving = false;
    if (result.kind === "unauthorized") return ctx.signedOut();
    const answered = result.kind === "ok" ? (result.value as { prices?: unknown }).prices : null;
    if (Array.isArray(answered) && answered.every(isSeatPrice)) {
      wasSaved = true;
      showRows(answered, rows.map((row) => row.planKey));
    } else saveFailure = result.kind === "ok" ? { kind: "failed" } : result;
    paint();
  }

  function paint(): void {
    const l = lang();
    title.textContent = tt(l, "pricesTitle");
    note.textContent = tt(l, "pricesNote");
    loading.hidden = loaded || readFailure !== null;
    loading.textContent = tt(l, "pricesLoading");
    problem.hidden = saveFailure === null && readFailure === null;
    if (saveFailure !== null) problem.textContent = failureLine(saveFailure);
    else problem.textContent = readFailure === null ? "" : `${tt(l, "pricesLoadFailed")} ${failureText(l, readFailure)}`;
    retry.hidden = readFailure === null;
    retry.textContent = tt(l, "tryAgain");
    plansUnknown.hidden = !loaded || plansRead;
    plansUnknown.textContent = tt(l, "pricesPlansUnknown");
    empty.hidden = !loaded || rows.length > 0;
    empty.textContent = tt(l, "pricesEmpty");
    form.hidden = !loaded || rows.length === 0;
    for (const row of rows) row.paint(l);
    save.textContent = tt(l, saving ? "saving" : "pricesSave");
    saved.textContent = wasSaved ? tt(l, "pricesSaved") : "";
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void submit();
  });
  retry.addEventListener("click", () => void read());
  paint();
  void read();
  return { element, paint };
}
