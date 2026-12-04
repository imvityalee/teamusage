import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import type { CompanySeats } from "@teamusage/shared";
import { fullView, stagesOf } from "./company.fixture.js";
import { seatsSection } from "./seats.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

const seats = (): CompanySeats => fullView().seats as CompanySeats;
const rows = (section: HTMLElement) => [...section.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent));

describe("the table", () => {
  test("per plan: the seats, the stages of its people, the seat price, the seats' cost and the usage at API prices, marked an estimate", () => {
    const section = seatsSection(doc, "en", seats()) as HTMLElement;
    expect(section.querySelector("h2")?.textContent).toBe("Seats");
    expect([...section.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Plan", "Seats", "Stages", "Seat price a month", "Seats cost", "Usage at API prices (estimate)"]);
    expect(rows(section)).toEqual([
      ["Claude Team Premium", "3", "Daily 1, Regular 1, Occasional 1, Not started 0", "$150.00", "$450.00", "$1,200.00"],
      ["Claude Max 5x", "2", "Daily 1, Regular 1, Occasional 0, Not started 0", "Not set", "—", "$300.00"],
      ["Usage without a plan", "—", "Daily 0, Regular 1, Occasional 0, Not started 0", "—", "—", "$100.00"],
    ]);
    expect(section.querySelectorAll("tbody .stage-bar.thin")).toHaveLength(3);
    expect(section.querySelector("tbody tr td:nth-child(3)")?.getAttribute("title")).toBe("Daily 1, Regular 1, Occasional 1, Not started 0");
  });

  test("names its month with the year and says the usage at API prices is an estimate, and that a seat nobody connected cannot be seen", () => {
    const notes = [...(seatsSection(doc, "en", seats()) as HTMLElement).querySelectorAll(".block-note")].map((p) => p.textContent);
    expect(notes).toEqual(["Nov 2026. Usage at API prices is an estimate.", "A seat that nobody connected cannot be seen here, so seats that are paid for and unused are not in this table."]);
  });

  test("in Russian, the month note has one full stop and starts with «За»", () => {
    const note = (seatsSection(doc, "ru", seats()) as HTMLElement).querySelector(".block-note")?.textContent;
    expect(note).toBe("За нояб. 2026 г.: использование по ценам API — оценка.");
  });

  test("in Russian", () => {
    const section = seatsSection(doc, "ru", seats()) as HTMLElement;
    expect(section.querySelector("h2")?.textContent).toBe("Подписки");
    expect(rows(section)[2]?.[0]).toBe("Использование без тарифа");
    expect(section.querySelectorAll(".block-note")[1]?.textContent).toMatch(/^Подписку, к которой никто не подключился/);
  });

  test("without usage without a plan there is no such row; a month with no usage at all draws nothing", () => {
    const only = seatsSection(doc, "en", { ...seats(), unlabelled: null }) as HTMLElement;
    expect(rows(only)).toHaveLength(2);
    expect(seatsSection(doc, "en", { month: "2026-11", plans: [], unlabelled: null })).toBeNull();
  });
});

describe("worst-case data", () => {
  test("13 plans, no plan name that is known, 9,999,999,999 dollars and a stage of 0 people", () => {
    const plans = Array.from({ length: 13 }, (_, i) => ({ planKey: i % 2 ? "claude:max_20x" : "codex:plus", seats: 1, priceSet: true, usdMonth: 9_999_999_999, seatCost: 9_999_999_999, apiCost: 9_999_999_999, stages: stagesOf() }));
    const section = seatsSection(doc, "en", { ...seats(), plans, unlabelled: null }) as HTMLElement;
    expect(rows(section)).toHaveLength(13);
    expect(rows(section)[0]?.slice(3)).toEqual(["$9,999,999,999.00", "$9,999,999,999.00", "$9,999,999,999.00"]);
  });
});
