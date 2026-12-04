import { Window } from "happy-dom";
import { afterAll, expect, test } from "vitest";
import { TREND } from "./company.fixture.js";
import { trendSection } from "./trend.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

test("draws six columns, oldest first, each with the stages of its month in the stage order", () => {
  const cols = [...trendSection(doc, "en", TREND).querySelectorAll(".trend-col")];
  expect(cols).toHaveLength(6);
  expect(cols.map((c) => c.getAttribute("data-month"))).toEqual(TREND.map((c) => c.month));
  expect([...(cols[5] as Element).querySelectorAll("rect")].map((r) => r.getAttribute("class"))).toEqual(["stage-daily", "stage-regular", "stage-occasional"]);
});

test("each column's segments are a share of the tallest column, so the bars compare", () => {
  const heights = [...trendSection(doc, "en", TREND).querySelectorAll(".trend-col")].map((col) =>
    [...col.querySelectorAll("rect")].reduce((sum, r) => sum + Number(r.getAttribute("height")), 0),
  );
  expect(Math.max(...heights)).toBeCloseTo(100);
  expect(heights[0]! / heights[5]!).toBeCloseTo(7 / 18);
});

test("has a text alternative: a table of the months and the stages, and the bars are hidden from a screen reader", () => {
  const section = trendSection(doc, "en", TREND);
  const rows = [...section.querySelectorAll(".sr table tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent));
  expect(rows[5]).toEqual(["Dec 2026", "9", "6", "3", "0"]);
  expect([...section.querySelectorAll(".sr table thead th")].map((c) => c.textContent)).toEqual(["Month", "Daily", "Regular", "Occasional", "Not started"]);
  expect(section.querySelector(".trend-bars")?.getAttribute("aria-hidden")).toBe("true");
});

test("labels the months in the page's language", () => {
  expect([...trendSection(doc, "ru", TREND).querySelectorAll(".trend-label")].map((l) => l.textContent)).toEqual(["июль", "авг.", "сент.", "окт.", "нояб.", "дек."]);
});

test("a month nobody was seen in draws no segment and keeps its label", () => {
  const empty = TREND.map((c) => ({ ...c, stages: { daily: 0, regular: 0, occasional: 0, not_started: 0 } }));
  const section = trendSection(doc, "en", empty);
  expect(section.querySelectorAll(".trend-col rect")).toHaveLength(0);
  expect(section.querySelectorAll(".trend-label")).toHaveLength(6);
});
