import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import { stageSection, segmentBar } from "./stage-bar.js";
import { STAGE_ORDER } from "./stages.js";
import { STAGES } from "./company.fixture.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

describe("the stage bar", () => {
  test("has one segment for each stage that holds people, in the one stage order, and none for a stage of 0", () => {
    const bar = segmentBar(doc, STAGES, "wide");
    const stages = [...bar.querySelectorAll("rect")].map((r) => r.getAttribute("data-stage"));
    expect(stages).toEqual(["daily", "regular", "occasional", "not_connected"]);
    expect(STAGE_ORDER).toEqual(["daily", "regular", "occasional", "not_started", "not_connected"]);
  });

  test("gives each segment a width in proportion to its count, and every segment its stage's class", () => {
    const rects = [...segmentBar(doc, STAGES, "wide").querySelectorAll("rect")];
    const widths = rects.map((r) => Number(r.getAttribute("width")));
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(1000);
    expect(widths[0]! / widths[1]!).toBeCloseTo(9 / 6);
    expect(rects.map((r) => r.getAttribute("class"))).toEqual(["stage-daily", "stage-regular", "stage-occasional", "stage-not-connected"]);
    expect(segmentBar(doc, STAGES, "wide").querySelector("[style]")).toBeNull();
  });

  test("a team of nobody draws a track and no segment", () => {
    const bar = segmentBar(doc, { daily: 0, regular: 0, occasional: 0, not_started: 0, not_connected: 0 }, "thin");
    expect(bar.querySelectorAll("rect")).toHaveLength(0);
    expect(bar.classList.contains("thin")).toBe(true);
  });

  test("100,000 people in one stage is one whole segment", () => {
    const rects = segmentBar(doc, { daily: 100_000, regular: 0, occasional: 0, not_started: 0, not_connected: 0 }, "wide").querySelectorAll("rect");
    expect(rects).toHaveLength(1);
    expect(Number(rects[0]?.getAttribute("width"))).toBeCloseTo(1000);
  });
});

describe("the stage section", () => {
  const section = (lang: "en" | "ru") => stageSection(doc, lang, STAGES);

  test("carries the counts in a legend, in stage order, with a stage of 0 still named", () => {
    const items = [...section("en").querySelectorAll(".legend li")].map((li) => li.textContent);
    expect(items).toEqual(["Daily9", "Regular6", "Occasional3", "Not started0", "Not connected6"]);
  });

  test("has the same numbers as a table for a screen reader", () => {
    const table = section("en").querySelector(".sr table") as HTMLTableElement;
    expect([...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent))).toEqual([
      ["Daily", "9"], ["Regular", "6"], ["Occasional", "3"], ["Not started", "0"], ["Not connected", "6"],
    ]);
    expect(table.querySelector("caption")?.textContent).toBe("People by stage");
    expect(section("en").querySelector(".stage-bar")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("names the stages in Russian, the owner's words", () => {
    const names = [...section("ru").querySelectorAll(".sr table tbody th")].map((c) => c.textContent);
    expect(names).toEqual(["Ежедневно", "Регулярно", "Изредка", "Не начато", "Нет подключения"]);
  });

  test("a count of 9,999,999,999 is written whole in the legend", () => {
    const big = stageSection(doc, "en", { ...STAGES, daily: 9_999_999_999 });
    expect(big.querySelector(".legend li")?.textContent).toBe("Daily9,999,999,999");
  });
});
