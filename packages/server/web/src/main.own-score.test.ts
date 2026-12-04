import { afterEach, expect, test } from "vitest";
import { bootDashboard, busy, sent, shown } from "./dashboard/page.fixture.js";
import { json, member, user, type Page } from "./site/page.fixture.js";
import { memberStatsFixture, statsFixture } from "./test-fixtures.js";

/** The dashboard's link to the company page, and the member's own "stage · score" on their own page. */

const T = "1111111111111111";
const MEMBERS_TEAM = "3333333333333333"; // the team of `member()` (site/page.fixture.ts)
const OWN_ID = 4; // the memberId of `member()`
let page: Page | undefined;

afterEach(async () => {
  await page?.close();
  page = undefined;
});

/** The answer of `GET /api/company` for a member: their own score, with the evidence the dashboard does not read. */
const company = (stage: string, score: number, rest: object = {}) => json({ scoreVersion: 1, to: "2026-11-18", scoreAccounts: "all", me: { score, stage, isNew: false, evidence: {} }, ...rest });
/** The statistics of member `OWN_ID`'s own page. */
const ownStats = () => {
  const s = memberStatsFixture();
  return json({ ...s, members: s.members.map((m) => ({ ...m, id: OWN_ID })) });
};
const companyCalls = (p: Page) => sent(p).filter((c) => c.path === "/api/company");
const link = (p: Page) => p.$<HTMLAnchorElement>("#company-link");
const ownBlock = (p: Page) => p.doc.querySelector(".own-score");

test("the header links to the company page of the team on a hosted server, keeping ?team=", async () => {
  page = await bootDashboard(`/dashboard?team=${T}`, user([{ id: T, name: "Acme", role: "owner" }]), json(statsFixture()));
  expect(link(page).hidden).toBe(false);
  expect(link(page).getAttribute("href")).toBe(`/company?team=${T}`);
  expect(link(page).textContent).toBe("Company view");
  page.press('#lang button[data-lang="ru"]');
  expect(link(page).textContent).toBe("Обзор по компании");
});

test("a member's header links to the company page of their own team", async () => {
  page = await bootDashboard(`/dashboard?team=${T}`, member("Acme"), json(statsFixture()));
  expect(link(page).hidden).toBe(false);
  expect(link(page).getAttribute("href")).toBe(`/company?team=${MEMBERS_TEAM}`);
});

test("a self-hosted dashboard and the demo have no link to the company page", async () => {
  page = await bootDashboard("/", json(statsFixture()));
  expect(link(page).hidden).toBe(true);
  expect(link(page).hasAttribute("href")).toBe(false);
  await page.close();
  page = await bootDashboard("/demo", json(statsFixture()));
  expect(link(page).hidden).toBe(true);
  expect(link(page).hasAttribute("href")).toBe(false);
});

test("a member's own page shows 'stage · score' with a link to the company page, in both languages", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, member("Acme"), ownStats(), company("daily", 83));
  expect(companyCalls(page)).toEqual([{ path: "/api/company", team: MEMBERS_TEAM, member: null }]);
  expect(page.$(".own-score .own-label").textContent).toBe("Usage score");
  expect(page.$(".own-score .own-value").textContent).toBe("Daily · 83");
  expect(page.$(".own-score a").getAttribute("href")).toBe(`/company?team=${MEMBERS_TEAM}`);
  expect(page.$(".own-score a").textContent).toBe("How this is counted");
  page.press('#lang button[data-lang="ru"]');
  expect(page.$(".own-score .own-label").textContent).toBe("Балл использования");
  expect(page.$(".own-score .own-value").textContent).toBe("Ежедневно · 83");
  expect(page.$(".own-score a").textContent).toBe("Как это считается");
});

test("an answer that gave no score is asked again with the next load of the page", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, member("Acme"), ownStats(), json({ error: "busy" }, 500), ownStats(), company("daily", 83));
  expect(ownBlock(page)).toBeNull();
  page.press('#range button[data-days="30"]');
  await page.flush();
  expect(companyCalls(page)).toHaveLength(2);
  expect(page.$(".own-score .own-value").textContent).toBe("Daily · 83");
});

test("a member in an admins-only team still sees their own score: the answer holds nothing else", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, member("Acme"), ownStats(), company("not_started", 0));
  expect(page.$(".own-score .own-value").textContent).toBe("Not started · 0");
});

test("another member's page shows no score and sends no company request", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/1`, member("Acme"), json(memberStatsFixture()));
  expect(ownBlock(page)).toBeNull();
  expect(companyCalls(page)).toEqual([]);
});

test("the team page of a member sends no company request", async () => {
  page = await bootDashboard(`/dashboard?team=${T}`, member("Acme"), json(statsFixture()));
  expect(companyCalls(page)).toEqual([]);
});

test("an owner who is not a member sees nobody's score on a member's page", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, user([{ id: T, name: "Acme", role: "owner" }]), ownStats());
  expect(ownBlock(page)).toBeNull();
  expect(companyCalls(page)).toEqual([]);
});

test("a self-hosted member page and the demo's send no company request", async () => {
  page = await bootDashboard(`/#/member/${OWN_ID}`, ownStats());
  expect(companyCalls(page)).toEqual([]);
  await page.close();
  page = await bootDashboard(`/demo#/member/${OWN_ID}`, ownStats());
  expect(companyCalls(page)).toEqual([]);
});

test.each<[string, () => Response | Error]>([
  ["a network error", () => new Error("offline")],
  ["a busy answer", () => busy(30)],
  ["a server error", () => json({ error: "boom" }, 500)],
  ["an answer without the member's score", () => json({ scoreVersion: 1, to: "2026-11-18", scoreAccounts: "all" })],
])("%s of the company request leaves the page as it is, with no error", async (_name, reply) => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, member("Acme"), ownStats(), reply());
  expect(ownBlock(page)).toBeNull();
  expect(shown(page)).toEqual(["team-name", "account", "filterbar", "stats"]);
  expect(page.$("#member-heading").textContent).toBe("Alice Archer");
  expect(page.logged).toEqual([]);
});

test("a filter change on the member's own page does not ask for the score again", async () => {
  page = await bootDashboard(`/dashboard?team=${T}#/member/${OWN_ID}`, member("Acme"), ownStats(), company("regular", 55), ownStats());
  page.press("#range button[data-days='30']");
  await page.flush();
  expect(companyCalls(page)).toHaveLength(1);
  expect(page.$(".own-score .own-value").textContent).toBe("Regular · 55");
});
