import { afterEach, describe, expect, test } from "vitest";
import { openFilterList, pressKey, rowBoxes, tickBox, type FilterKind } from "./dashboard/filter-menu.fixture.js";
import { bootDashboard } from "./dashboard/page.fixture.js";
import { json, type Page } from "./site/page.fixture.js";
import { statsFixture } from "./test-fixtures.js";

/** The Period and Filter menus of the dashboard: which is open, how they open and close, what the Filter button shows. */

let page: Page | undefined;
afterEach(async () => {
  await page?.close();
  page = undefined;
});

/** Opens the dashboard with `answers` copies of the statistics: the first load and each load a test causes. */
async function boot(answers: number): Promise<void> {
  page = await bootDashboard("/", ...Array.from({ length: answers }, () => json(statsFixture())));
}
const p = () => page as Page;
const doc = () => p().doc;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => p().$<T>(sel);
const open = (kind: FilterKind) => openFilterList(doc(), kind);
const boxes = (kind: FilterKind) => rowBoxes(doc(), kind);
const tick = (box: HTMLInputElement | undefined) => tickBox(p().win, box);
const key = (k: string, target?: EventTarget) => pressKey(p().win, doc(), k, target);
const flush = () => p().flush();

test("Escape closes the list and gives focus back to its button, a second Escape closes the menu; so does a click outside", async () => {
  await boot(1);
  open("models");
  expect($("#filter-menu").hidden).toBe(false);
  expect($("#filter-btn").getAttribute("aria-expanded")).toBe("true");
  expect($("#models-btn").getAttribute("aria-expanded")).toBe("true");
  const search = $<HTMLInputElement>("#model-search");
  search.focus();
  key("Escape", search);
  expect(doc().querySelector(".sect-list")).toBeNull();
  expect($("#models-btn").getAttribute("aria-expanded")).toBe("false");
  expect(doc().activeElement?.id).toBe("models-btn");
  expect($("#filter-menu").hidden).toBe(false);
  key("Escape");
  expect($("#filter-menu").hidden).toBe(true);
  expect($("#filter-btn").getAttribute("aria-expanded")).toBe("false");
  expect(doc().activeElement?.id).toBe("filter-btn");

  // A click outside closes the menu, and its open list with it.
  open("agents");
  expect(doc().querySelector("#agents-pop")).not.toBeNull();
  $("#stats").click();
  expect(doc().querySelector(".sect-list")).toBeNull();
  expect($("#filter-menu").hidden).toBe(true);

  // The list's button opens and closes it; the menu stays.
  open("agents");
  open("agents");
  expect(doc().querySelector(".sect-list")).toBeNull();
  expect($("#filter-menu").hidden).toBe(false);
  expect(p().calls).toHaveLength(1);
});

test("the Period and Filter menus: one open at a time, Filter shows its count, a preset closes Period and focuses its button", async () => {
  await boot(3);
  expect([$("#period-text").textContent, $("#filter-text").textContent]).toEqual(["Past 3 months", "Filter"]);
  expect($("#period-menu").hidden).toBe(true);
  $("#period-btn").click();
  expect($("#period-menu").hidden).toBe(false);
  expect($("#period-btn").getAttribute("aria-expanded")).toBe("true");
  $("#filter-btn").click();
  expect($("#period-menu").hidden).toBe(true);
  expect($("#period-btn").getAttribute("aria-expanded")).toBe("false");
  expect($("#filter-menu").hidden).toBe(false);
  $("#filter-btn").click();
  expect($("#filter-menu").hidden).toBe(true);

  $("#period-btn").click();
  $('#range button[data-days="30"]').click();
  await flush();
  expect($("#period-menu").hidden).toBe(true);
  expect($("#period-text").textContent).toBe("Past month");
  expect(doc().activeElement?.id).toBe("period-btn");

  // A custom range reads "Custom range".
  $<HTMLInputElement>("#from").value = "2026-01-01";
  $<HTMLInputElement>("#from").dispatchEvent(new (p().win.Event)("change", { bubbles: true }) as unknown as Event);
  await flush();
  expect($("#period-text").textContent).toBe("Custom range");
});

test("a menu opened from the keyboard appears at once; one opened with the pointer may grow in", async () => {
  await boot(1);
  const press = (detail: number) => $("#period-btn").dispatchEvent(new (p().win.MouseEvent)("click", { bubbles: true, detail }) as unknown as Event);
  // Enter or Space on a button arrives as a click with no press count.
  press(0);
  expect($("#period-menu").hidden).toBe(false);
  expect($("#period-menu").hasAttribute("data-instant")).toBe(true);
  press(0);
  press(1);
  expect($("#period-menu").hidden).toBe(false);
  expect($("#period-menu").hasAttribute("data-instant")).toBe(false);
});

test("the Filter button counts the selections and is marked while there are any", async () => {
  await boot(3);
  expect($("#filter-btn").classList.contains("on")).toBe(false);
  open("agents");
  tick(boxes("agents")[0]);
  await flush();
  tick(boxes("agents")[1]);
  await flush();
  expect($("#filter-text").textContent).toBe("Filter · 2");
  expect($("#filter-btn").classList.contains("on")).toBe(true);
});

