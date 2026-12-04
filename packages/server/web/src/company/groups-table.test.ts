import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import type { GroupCounts } from "@teamusage/shared";
import { GROUP_COUNTS, GROUP_ROWS, stagesOf } from "./company.fixture.js";
import { groupsSection } from "./groups-table.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

/** The section of a non-empty list of groups. */
const sectionOf = (lang: "en" | "ru", groups: GroupCounts[]) => groupsSection(doc, lang, groups) as HTMLElement;

const rows = (section: HTMLElement) => [...section.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.querySelector(".cell-text")?.textContent ?? c.textContent));

describe("groups that came full", () => {
  test("a row for each group: people (connected of headcount), a stage bar and the median score", () => {
    const section = sectionOf("en", GROUP_ROWS);
    expect([...section.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Group", "People", "Stages", "Median score"]);
    expect(rows(section)).toEqual([["Mobile", "9 of 12", "Daily 4, Regular 3, Occasional 2, Not started 0, Not connected 3", "70"], ["Backend", "9", "Daily 4, Regular 3, Occasional 2, Not started 0, Not connected 0", "—"]]);
    expect(section.querySelectorAll("tbody .stage-bar.thin")).toHaveLength(2);
    expect(section.querySelector(".groups-merged")).toBeNull();
  });

  test("a median with a half is written in the page's language, a whole one without decimals", () => {
    const groups = [{ ...GROUP_COUNTS[0]!, medianScore: 9.5 }, GROUP_COUNTS[0]!];
    expect(rows(sectionOf("ru", groups)).map((r) => r[3])).toEqual(["9,5", "70"]);
    expect(rows(sectionOf("en", groups)).map((r) => r[3])).toEqual(["9.5", "70"]);
  });

  test("the stages of a thin bar are also its tooltip, so a bar can be read without its colours", () => {
    const cell = sectionOf("en", GROUP_ROWS).querySelector("tbody tr td:nth-child(3)");
    expect(cell?.getAttribute("title")).toBe("Daily 4, Regular 3, Occasional 2, Not started 0, Not connected 3");
  });

  test("says when the headcount was set, in the page's language", () => {
    expect(sectionOf("en", GROUP_ROWS).querySelector("tbody tr .headcount-at")?.textContent).toBe("headcount of Nov 20, 2026");
    expect(sectionOf("ru", GROUP_ROWS).querySelector("tbody tr .headcount-at")?.textContent).toMatch(/^численность на 20 нояб\./);
  });
});

describe("groups that came merged", () => {
  const merged = [...GROUP_COUNTS.slice(0, 1).map((g) => ({ ...g, merged: true, groupId: null, name: null })), { ...GROUP_COUNTS[1]!, groupId: null, name: null }];

  test("draws them as the full ones are drawn and says in one line that small groups were merged", () => {
    const section = sectionOf("en", merged);
    expect(section.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(section.querySelector(".groups-merged")?.textContent).toBe("Groups with few people are shown together, so that no one can be picked out.");
    expect(rows(section)[0]?.[0]).toBe("Small groups together");
    expect(rows(section)[1]?.[0]).toBe("No group");
  });
});

describe("worst-case data", () => {
  test("a 40-character name, non-Latin and emoji names are drawn whole, as text", () => {
    const names = ["N".repeat(40), "Мобильная разработка", "开发组 🚀", "<img src=x onerror=alert(1)>"];
    const section = sectionOf("en", names.map((name, i) => ({ ...GROUP_COUNTS[0]!, groupId: i, name })));
    expect(rows(section).map((r) => r[0])).toEqual(names);
    expect(section.querySelector("img")).toBeNull();
  });

  test("50 groups are 50 rows; a headcount of 100,000 and a stage of 0 people are written out", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ ...GROUP_COUNTS[0]!, groupId: i, name: `Group ${i}` }));
    expect(sectionOf("en", many).querySelectorAll("tbody tr")).toHaveLength(50);
    const big = sectionOf("en", [{ ...GROUP_COUNTS[0]!, connected: 99_999, headcount: 100_000, notConnected: 1, stages: stagesOf(99_999, 0, 0, 0) }]);
    expect(rows(big)[0]?.[1]).toBe("99,999 of 100,000");
  });

  test("an empty list of groups draws no table", () => {
    expect(groupsSection(doc, "en", [])).toBeNull();
  });
});
