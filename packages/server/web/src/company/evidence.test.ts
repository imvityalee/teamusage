import { scoreOf } from "@teamusage/shared";
import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import { evidenceBody, ownEvidence } from "./evidence.js";
import { days28, evidenceOf } from "./people.fixture.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

const WORK = { sentWorkCounts: true };
const body = (lang: "en" | "ru" = "en", over = {}, completeness: Parameters<typeof evidenceBody>[3] = WORK) => evidenceBody(doc, lang, evidenceOf(over), completeness);
const rowsOf = (el: Element, selector: string) => [...el.querySelectorAll(`${selector} tr`)].map((tr) => [...tr.children].map((c) => c.textContent));

describe("the sum", () => {
  test("the page's own fixture adds up by the formula: 14 active days of 200,000 tokens in all four blocks give 67, Regular", () => {
    expect(scoreOf(days28().map((d) => d.scoreTokens))).toMatchObject({ score: 67, stage: "regular" });
    expect(evidenceOf()).toMatchObject({ score: 67, stage: "regular" });
  });

  test("the three parts to at most three decimals, with no trailing zeros, their sum, and the score rounded once: the printed column adds up", () => {
    const el = body();
    expect(el.querySelector(".evidence-head")?.textContent).toBe("Regular · 67, formula version 1");
    expect(rowsOf(el, ".evidence-sum")).toEqual([["Part", "Points"], ["Regularity", "43.75"], ["Consistency", "20"], ["Depth", "3.01"], ["Sum", "66.76"], ["Score, rounded", "67"]]);
    expect(el.querySelector(".evidence-active")?.textContent).toBe("Active days in the window: 14 of 28");
  });

  test("in Russian the parts and their sum have a decimal comma", () => {
    const el = body("ru", { score: 16, parts: { regularity: 3.125, consistency: 5, depth: 7.4659 } });
    expect(rowsOf(el, ".evidence-sum").slice(1)).toEqual([["Регулярность", "3,125"], ["Постоянство", "5"], ["Глубина", "7,465"], ["Сумма", "15,59"], ["Балл после округления", "16"]]);
  });

  test("the sum is the sum of the parts as printed, and rounds to the score even a hair under a half", () => {
    const small = body("en", { score: 16, parts: { regularity: 3.125, consistency: 5, depth: 7.4659 } });
    expect(rowsOf(small, ".evidence-sum").slice(1)).toEqual([["Regularity", "3.125"], ["Consistency", "5"], ["Depth", "7.465"], ["Sum", "15.59"], ["Score, rounded", "16"]]);
    const edge = body("en", { score: 72, parts: { regularity: 43.75, consistency: 20, depth: 8.74996 } });
    expect(rowsOf(edge, ".evidence-sum").slice(1)).toEqual([["Regularity", "43.75"], ["Consistency", "20"], ["Depth", "8.749"], ["Sum", "72.499"], ["Score, rounded", "72"]]);
  });

  test("a score of 0 and of 100, with parts that are not round", () => {
    const zero = body("en", { score: 0, stage: "not_started", parts: { regularity: 0, consistency: 0, depth: 0 }, days: days28({ scoreTokens: 0, active: false }) });
    expect(rowsOf(zero, ".evidence-sum").slice(-2)).toEqual([["Sum", "0"], ["Score, rounded", "0"]]);
    const top = body("en", { score: 100, stage: "daily", parts: { regularity: 50, consistency: 20, depth: 30 } });
    expect(rowsOf(top, ".evidence-sum").slice(-2)).toEqual([["Sum", "100"], ["Score, rounded", "100"]]);
    const odd = body("en", { parts: { regularity: 43.75, consistency: 15, depth: 12.3456 } });
    expect(rowsOf(odd, ".evidence-sum")[4]).toEqual(["Sum", "71.095"]);
  });

  test("a line gives the median of the active days' tokens, so that the auditor need not find it among 28 numbers", () => {
    const tokens = (...active: number[]) => days28({ scoreTokens: 0, active: false }).map((d, i) => (active[i] === undefined ? d : { ...d, scoreTokens: active[i]!, active: true }));
    const median = (days: ReturnType<typeof tokens>, lang: "en" | "ru" = "en") => body(lang, { days }).querySelector(".evidence-median")?.textContent;
    expect(median(tokens(150_000, 250_000, 900_000))).toBe("Median active day: 250,000 tokens.");
    expect(median(tokens(150_000, 250_000))).toBe("Median active day: 200,000 tokens, the mean of the two middle days.");
    expect(median(tokens(150_000, 250_000), "ru")).toBe("Медианный активный день: 200\u00a0000 токенов — среднее двух средних дней.");
    expect(median(tokens())).toBeUndefined();
  });

  test("the days table's scroller can be reached from the keyboard and is named after its heading", () => {
    const scroller = body().querySelector(".scroll") as HTMLElement;
    expect([scroller.getAttribute("tabindex"), scroller.getAttribute("role"), scroller.getAttribute("aria-label")]).toEqual(["0", "region", "The 28 days"]);
  });

  test("in Russian", () => {
    const el = body("ru");
    expect(el.querySelector(".evidence-head")?.textContent).toBe("Регулярно · 67, версия формулы 1");
    expect(rowsOf(el, ".evidence-sum")[1]).toEqual(["Регулярность", "43,75"]);
    expect(el.querySelector(".evidence-active")?.textContent).toBe("Активных дней в окне: 14 из 28");
  });

  test("the two tables carry a label of their own", () => {
    const el = body();
    expect(el.querySelector(".evidence-sum")?.getAttribute("aria-label")).toBe("How the score is added up");
    expect(el.querySelector(".evidence-days")?.getAttribute("aria-label")).toBe("The 28 days");
  });
});

describe("the 28 days", () => {
  test("a table of the 28 days, then a row of totals, that an auditor can add up", () => {
    const el = body();
    const rows = rowsOf(el, ".evidence-days");
    expect(rows[0]).toEqual(["Date", "Tokens", "Active", "Sessions", "File edits", "Lines added", "Of them in existing files", "Lines removed"]);
    expect(rows[1]).toEqual(["Nov 7", "200,000", "Yes", "2", "3", "10", "4", "1"]);
    expect(rows[2]?.slice(0, 3)).toEqual(["Nov 8", "50,000", "No"]);
    expect(rows).toHaveLength(1 + 28 + 1);
    expect(rows[29]).toEqual(["Total", "3,500,000", "14", "56", "84", "280", "112", "28"]);
    expect(el.querySelector(".evidence-days tbody tr:last-child td:last-child")?.textContent).toBe("1");
  });

  test("work counts that were never sent are dashes, not zeros, in the rows and in the totals", () => {
    const rows = rowsOf(body("en", { days: days28({ sessions: null, fileEdits: null, linesAdded: null, linesAddedExisting: null, linesRemoved: null }) }), ".evidence-days");
    expect(rows[1]?.slice(3)).toEqual(["—", "—", "—", "—", "—"]);
    expect(rows[29]).toEqual(["Total", "3,500,000", "14", "—", "—", "—", "—", "—"]);
  });

  test("28 empty days, 9,999,999,999 tokens in a day", () => {
    const empty = days28({ scoreTokens: 0, active: false, sessions: 0, fileEdits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 });
    expect(rowsOf(body("en", { days: empty }), ".evidence-days")[29]).toEqual(["Total", "0", "0", "0", "0", "0", "0", "0"]);
    const big = days28({ scoreTokens: 9_999_999_999 });
    expect(rowsOf(body("en", { days: big }), ".evidence-days")[1]?.[1]).toBe("9,999,999,999");
  });

  test("a strip of 28 cells, one for each day, the active ones marked, with a text alternative that says it in words", () => {
    const strip = body().querySelector(".day-strip") as HTMLElement;
    expect(strip.getAttribute("role")).toBe("img");
    expect(strip.getAttribute("aria-label")).toBe("Active days from Nov 7 to Dec 4: 14 of 28");
    expect(strip.querySelectorAll(".day-cell")).toHaveLength(28);
    expect(strip.querySelectorAll(".day-cell.on")).toHaveLength(14);
    expect((body("ru").querySelector(".day-strip") as HTMLElement).getAttribute("aria-label")).toBe("Активные дни с 7 нояб. по 4 дек.: 14 из 28");
  });

  test("a window of no days draws no strip and no rows, and does not throw", () => {
    const el = body("en", { days: [] });
    expect(el.querySelector(".day-strip")).toBeNull();
    expect(el.querySelectorAll(".evidence-days tbody tr")).toHaveLength(0);
  });

  test("the sessions head has the button that opens the sessions note", () => {
    expect(body().querySelector(".evidence-days .note-btn")?.getAttribute("aria-label")).toBe("What is a session?");
  });
});

describe("the completeness line", () => {
  test("the last sync, whether work counts came, the plugin's version, and that gaps make figures too low", () => {
    const line = body("en", {}, { sentWorkCounts: true, lastSyncAt: "2026-12-03T10:00:00.000Z", version: "0.5.0" }).querySelector(".completeness") as HTMLElement;
    expect(line.textContent).toBe("Last sync Dec 3, 2026 · Work counts sent · Plugin 0.5.0Gaps make the figures too low, never too high.");
  });

  test("no sync, no work counts and no known version", () => {
    const line = body("en", {}, { sentWorkCounts: false, lastSyncAt: null, version: null }).querySelector(".completeness") as HTMLElement;
    expect(line.textContent).toBe("No sync yet · No work counts sentGaps make the figures too low, never too high.");
  });

  test("a person's own evidence, which carries no sync time, says only whether work counts came, from its days", () => {
    expect(ownEvidence(doc, "en", evidenceOf()).querySelector(".completeness")?.textContent).toBe("Work counts sentGaps make the figures too low, never too high.");
    const none = days28({ sessions: null, fileEdits: null, linesAdded: null, linesAddedExisting: null, linesRemoved: null });
    expect(ownEvidence(doc, "en", evidenceOf({ days: none })).querySelector(".completeness")?.textContent).toMatch(/^No work counts sent/);
  });
});

test("the person's own block is a section with a heading and the same body", () => {
  const block = ownEvidence(doc, "en", evidenceOf());
  expect(block.tagName).toBe("SECTION");
  expect(block.querySelector("h2")?.textContent).toBe("How the score is added up");
  expect(block.querySelectorAll(".day-cell")).toHaveLength(28);
  expect(ownEvidence(doc, "ru", evidenceOf()).querySelector("h2")?.textContent).toBe("Из чего сложился балл");
});
