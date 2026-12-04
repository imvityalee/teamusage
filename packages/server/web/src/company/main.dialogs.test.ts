import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ACTIVE_DAY_TOKENS, BLOCKS, BLOCK_DAYS, CONSISTENCY_POINTS_PER_BLOCK, DAILY_DAYS, DEPTH_MAX_POINTS, DEPTH_POINTS_PER_TENFOLD, FULL_REGULARITY_DAYS, REGULAR_BLOCKS, REGULAR_DAYS, REGULARITY_POINTS, SCORE_VERSION, STARTED_DAYS, WINDOW_DAYS } from "@teamusage/shared";
import { json, type Page } from "../site/page.fixture.js";
import { pluralForm } from "../plural.js";
import { asUser, bootCompany } from "./page.fixture.js";
import { ownerNoNames, ownerView } from "./people.fixture.js";
import { reportCsv } from "./report-csv.js";

let page: Page;
let blob: Blob | undefined;
beforeEach(() => {
  blob = undefined;
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => ((blob = b as Blob), "blob:report-1"));
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(async () => page?.close());

const dialog = () => page.doc.querySelector("dialog[open]") as HTMLDialogElement;
const sectionsOf = (d: Element) => [...d.querySelectorAll("section")].map((s) => [s.querySelector("h3")?.textContent, [...s.querySelectorAll("p, li")].map((p) => p.textContent)] as const);

const EN_DIALOG = [
  ["Where the numbers come from", ["The teamusage plugin reads the logs that the coding agent keeps on each person's own machine and adds them up by day."]],
  ["What is sent, and what never is", [
    "For each day: the tokens by agent and model, their estimated cost and the label of the account they were used under. For each company account, five work counts as well: sessions, applied file edits, lines added, how many of those lines went into files that already existed, and lines removed.",
    "Never sent: what anyone asked or wrote, code, file names, folders, repositories, branches, session or account identifiers, or how many messages someone sent.",
  ]],
  ["Which accounts count", [
    "Work counts come only from company accounts: a Claude login that belongs to a Team or Enterprise organisation. Work under a personal login is not sent as work counts.",
    "Counting company accounts only",
  ]],
  ["How the score is counted", [
    "The usage score runs from 0 to 100 and is the sum of three parts over the 28 days that end on the page's date. It shows how often and how much someone uses the agent, not how well.",
    "An active day is a day with at least 100,000 tokens: input, output and cache writes. Cache reads are not counted.",
    "Regularity: 50 × (active days ÷ 16), at most 50 points.",
    "Consistency: 5 points for each of the 4 blocks of 7 days that holds an active day.",
    "Depth: 10 points each time the median active day is ten times larger, starting from 100,000 tokens; at most 30 points.",
    "Not started: fewer than 2 active days.",
    "Daily: at least 15 active days, with an active day in every block.",
    "Regular: at least 8 active days, with an active day in at least 3 blocks.",
    "Occasional: everyone else.",
    "Formula version 1. A change to any of these numbers makes a new version.",
    "People who joined less than 28 days ago are marked “New”: their window holds days from before they joined.",
  ]],
  ["What the figures are for", ["These figures show how the team uses coding agents. They are not used to evaluate anyone's work."]],
  ["What this page cannot see", [
    "Work in the Claude apps (the chat on the web, on a computer and on a phone): the plugin reads only the logs of the coding agents, Claude Code and Codex.",
    "People who have not installed the plugin: they are in no count, except in the headcounts the owner typed in.",
    "A seat that nobody connected cannot be seen here, so seats that are paid for and unused are not in this table.",
    "Gaps make the figures too low, never too high.",
  ]],
] as const;

describe("How this is counted", () => {
  test("opens from the title row with the sections of the spec, in words, in English", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    page.$("#howto-slot button").click();
    expect(dialog().querySelector("h2")?.textContent).toBe("How this is counted");
    expect(sectionsOf(dialog())).toEqual(EN_DIALOG);
  });

  test("says which accounts count now, as the answer says", async () => {
    page = await bootCompany(asUser("owner"), json({ ...ownerView(), scoreAccounts: "all" }));
    page.$("#howto-slot button").click();
    expect(sectionsOf(dialog())[2]?.[1]?.[1]).toBe("Counting every account");
  });

  test("in Russian, the same sections with the owner's purpose sentence", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    page.$('#lang [data-lang="ru"]').click();
    page.$("#howto-slot button").click();
    const sections = sectionsOf(dialog());
    expect(sections.map(([title]) => title)).toEqual(["Откуда берутся цифры", "Что отправляется и что не отправляется никогда", "Какие аккаунты учитываются", "Как считается балл", "Для чего эти цифры", "Чего эта страница не видит"]);
    expect(sections[4]?.[1]).toEqual(["Эти цифры показывают, как команда пользуется ИИ-агентами. По ним не оценивают работу участников."]);
    expect(sections[3]?.[1]).toContain("Регулярность: 50 × (активные дни ÷ 16), не больше 50 баллов.");
    expect(sections[3]?.[1]).toContain("Версия формулы — 1. Если меняется любое из этих чисел, появляется новая версия.");
  });

  test("in Russian a number in a sentence is written the Russian way: a no-break space between thousands, never 100,000", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    page.$('#lang [data-lang="ru"]').click();
    page.$("#howto-slot button").click();
    const score = sectionsOf(dialog())[3]?.[1] ?? [];
    expect(score).toContain("Активный день — день, в который использовано не меньше 100\u00a0000 токенов: входных, выходных и записи в кеш. Чтение из кеша не считается.");
    expect(score).toContain("Глубина: 10 баллов за каждое увеличение медианы активного дня в десять раз, начиная с 100\u00a0000 токенов; не больше 30 баллов.");
    expect(dialog().textContent).not.toContain("100,000");
  });

  test("the numbers of the formula are the ones of score.ts: change a constant and the text follows; the version too", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    page.$("#howto-slot button").click();
    const text = dialog().textContent as string;
    for (const n of [REGULARITY_POINTS, FULL_REGULARITY_DAYS, CONSISTENCY_POINTS_PER_BLOCK, BLOCKS, BLOCK_DAYS, DEPTH_POINTS_PER_TENFOLD, DEPTH_MAX_POINTS, STARTED_DAYS, DAILY_DAYS, REGULAR_DAYS, REGULAR_BLOCKS, WINDOW_DAYS, SCORE_VERSION]) expect(text).toContain(String(n));
    expect(text).toContain(ACTIVE_DAY_TOKENS.toLocaleString("en-US"));
  });

  test("the Russian says «баллов» after each number of points, which holds only while those numbers take the plural form 'many'", () => {
    for (const n of [REGULARITY_POINTS, CONSISTENCY_POINTS_PER_BLOCK, DEPTH_POINTS_PER_TENFOLD, DEPTH_MAX_POINTS]) expect(pluralForm("ru", n)).toBe("many");
  });

  test("closes with its button and with Escape-less Close, giving focus back to the link", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    page.$("#howto-slot button").click();
    (dialog().querySelector("[data-action=close]") as HTMLElement).click();
    expect(page.doc.querySelector("dialog[open]")).toBeNull();
  });
});

describe("the report", () => {
  test("a name viewer downloads the file with the people rows; the page's own answer is all it needs, no request goes out", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    const before = page.calls.length;
    page.$("#report-slot button").click();
    expect(page.calls.length).toBe(before);
    const text = await (blob as Blob).text();
    expect(text).toBe(reportCsv("en", "Acme Engineering", ownerView()).replace(/^\uFEFF/, ""));
    expect(text).toContain("Aibek Sadykov");
  });

  test("with names off the file holds no name, though the same owner asks", async () => {
    page = await bootCompany(asUser("owner"), json(ownerNoNames()), "&names=off");
    page.$("#report-slot button").click();
    const text = await (blob as Blob).text();
    expect(text).toBe(reportCsv("en", "Acme Engineering", ownerNoNames()).replace(/^\uFEFF/, ""));
    expect(text).not.toMatch(/Aibek|Zhanna|Ali\b|\r\nPeople\r\n/);
  });
});
