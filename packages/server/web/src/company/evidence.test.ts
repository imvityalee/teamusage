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
  test("the three parts to two decimals, their sum, and the score rounded once: the column adds up", () => {
    const el = body();
    expect(el.querySelector(".evidence-head")?.textContent).toBe("Occasional · 56, formula version 1");
    expect(rowsOf(el, ".evidence-sum")).toEqual([["Part", "Points"], ["Regularity", "25.00"], ["Consistency", "20.00"], ["Depth", "10.50"], ["Sum", "55.50"], ["Score, rounded", "56"]]);
    expect(el.querySelector(".evidence-active")?.textContent).toBe("Active days in the window: 14");
  });

  test("a score of 0 and of 100, with parts that are not round", () => {
    const zero = body("en", { score: 0, stage: "not_started", parts: { regularity: 0, consistency: 0, depth: 0 }, days: days28({ scoreTokens: 0, active: false }) });
    expect(rowsOf(zero, ".evidence-sum").slice(-2)).toEqual([["Sum", "0.00"], ["Score, rounded", "0"]]);
    const top = body("en", { score: 100, stage: "daily", parts: { regularity: 50, consistency: 20, depth: 30 } });
    expect(rowsOf(top, ".evidence-sum").slice(-2)).toEqual([["Sum", "100.00"], ["Score, rounded", "100"]]);
    const odd = body("en", { parts: { regularity: 43.75, consistency: 15, depth: 12.3456 } });
    expect(rowsOf(odd, ".evidence-sum")[4]).toEqual(["Sum", "71.10"]);
  });

  test("in Russian", () => {
    const el = body("ru");
    expect(el.querySelector(".evidence-head")?.textContent).toBe("Изредка · 56, версия формулы 1");
    expect(rowsOf(el, ".evidence-sum")[1]).toEqual(["Регулярность", "25.00"]);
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
