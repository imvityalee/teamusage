import { planName } from "../accounts.js";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { uniqueId } from "../site/dialog.js";
import { MAX_SEAT_USD_MONTH, type SeatPrice } from "./prices-api.js";
import { tt } from "./strings.js";

/** The rows of the Seat prices card: a plan's name and the field for its price, a price typed in US dollars a month. */

export type PriceRow = { planKey: string; input: HTMLInputElement; element: HTMLElement; paint(lang: Lang): void };

/** The row of one plan, its price (if it has one) typed in. */
export function priceRow(doc: Document, lang: Lang, planKey: string, usdMonth: number | undefined): PriceRow {
  const id = uniqueId("price");
  const label = h(doc, "label", { for: `${id}-input`, class: "price-plan" });
  const input = h(doc, "input", { id: `${id}-input`, type: "text", inputmode: "decimal", autocomplete: "off", "aria-describedby": `${id}-unit`, "data-plan": planKey }) as HTMLInputElement;
  input.value = usdMonth === undefined ? "" : String(usdMonth);
  const unit = h(doc, "span", { id: `${id}-unit`, class: "price-unit" });
  const element = h(doc, "div", { class: "price-row" }, label, h(doc, "div", { class: "price-field" }, input, unit));
  const paint = (next: Lang): void => {
    label.textContent = planName(planKey, next);
    unit.textContent = tt(next, "priceUnit");
    input.placeholder = tt(next, "priceNotSet");
  };
  paint(lang);
  return { planKey, input, element, paint };
}

/** The prices typed in the rows, in the rows' order: a row left empty has none. `"invalid"` when one is not a number from 0 to the most. */
export function typedPrices(rows: readonly PriceRow[]): SeatPrice[] | "invalid" {
  const prices: SeatPrice[] = [];
  for (const { planKey, input } of rows) {
    const typed = input.value.trim().replace(",", ".");
    if (typed === "") continue;
    const usdMonth = /^\d{1,9}(\.\d{1,2})?$/.test(typed) ? Number(typed) : Number.NaN;
    if (!(usdMonth >= 0 && usdMonth <= MAX_SEAT_USD_MONTH)) return "invalid";
    prices.push({ planKey, usdMonth });
  }
  return prices;
}
