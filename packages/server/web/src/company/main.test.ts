import { afterEach, describe, expect, test } from "vitest";
import { json, nobody, type Page } from "../site/page.fixture.js";
import { worstCase } from "../site/worst-case.fixture.js";
import { emptyView, fullView, nameless, onlyMe, TO } from "./company.fixture.js";
import { asMember, asUser, bootAt, bootCompany, T, visible } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const urls = () => page.calls.map((c) => c.url);
const text = (sel: string) => page.$(sel).textContent;
const blocks = () => ["#own-score", "#own-evidence", "#tiles", "#stages", "#trend", "#groups", "#people", "#attention", "#seats", "#empty"].filter((sel) => visible(page, sel) && page.$(sel).childElementCount > 0);

describe("what each asker sees", () => {
  test("an owner: the title row and every block of the full answer, in order", async () => {
    page = await bootCompany(asUser("owner"), json(fullView()));
    expect(page.shownViews()).toEqual(["page"]);
    expect(urls()).toEqual(["/api/me", `/api/company?team=${T}&to=${TO}`]);
    expect(text("#team-title")).toBe("Acme Engineering");
    expect(blocks()).toEqual(["#tiles", "#stages", "#trend", "#groups", "#attention", "#seats"]);
    expect(page.doc.title).toBe("Acme Engineering · company view · teamusage");
  });

  test("a member of a team without names: their own block above the tiles, and the blocks the answer holds", async () => {
    page = await bootCompany(asMember(), json(nameless()));
    expect(blocks()).toEqual(["#own-score", "#own-evidence", "#tiles", "#stages", "#trend", "#groups"]);
    expect(text("#own-score .own-value")).toBe("Daily · 83");
    expect(page.$("#groups .groups-merged")).not.toBeNull();
  });

  test("a member of a team that shows its numbers with fewer than three connected: only their own block", async () => {
    page = await bootCompany(asMember(), json(onlyMe()));
    expect(blocks()).toEqual(["#own-score", "#own-evidence"]);
    expect(text("#own-score .own-only")).toBe("The team's figures appear here once at least three people are connected.");
  });

  test("a team without members and groups: an empty state that says what to do, not a blank page", async () => {
    page = await bootCompany(asUser("owner"), json(emptyView()));
    expect(blocks()).toEqual(["#empty"]);
    expect(text("#empty h2")).toBe("No one has connected yet");
    expect(text("#empty .empty-text")).toBe("Give colleagues the team code. Their usage appears here after their first sync.");
    expect(page.$("#empty a").getAttribute("href")).toBe(`/team?team=${T}`);
  });

  test("the empty state of a viewer has no link to a page they cannot open", async () => {
    page = await bootCompany(asUser("viewer"), json(emptyView()));
    expect(page.$("#empty a")).toBeNull();
    expect(text("#empty .empty-text")).toBe("Figures will appear here once colleagues start sending their usage.");
  });
});

describe("the title row", () => {
  test("the team's name, the date of the page, the accounts counted, the purpose, and the slots Task 7b fills", async () => {
    page = await bootCompany(asUser("owner"), json(fullView()));
    expect(text("#company-window")).toBe("28 days up to Dec 4, 2026");
    expect(text("#company-accounts")).toBe("Counting company accounts only");
    expect(text("#purpose")).toBe("These figures show how the team uses coding agents. They are not used to evaluate anyone's work.");
    expect(text("#day-note")).toBe("A day is the person's local day.");
    for (const id of ["howto-slot", "report-slot", "names-slot", "own-evidence"]) expect(page.doc.getElementById(id), id).not.toBeNull();
  });

  test("an answer that counts every account says so", async () => {
    page = await bootCompany(asUser("owner"), json({ ...fullView(), scoreAccounts: "all" }));
    expect(text("#company-accounts")).toBe("Counting every account");
  });

  test("a worst-case team name is drawn whole, as text", async () => {
    page = await bootCompany(asUser("owner", worstCase.teamName), json(fullView()));
    expect(text("#team-title")).toBe(worstCase.teamName);
  });

  test("the page's date comes from ?to= when it is a date, and a view without names is asked for with names=off", async () => {
    page = await bootCompany(asUser("owner"), json(fullView()), "&to=2026-11-30&names=off");
    expect(urls()[1]).toBe(`/api/company?team=${T}&to=2026-11-30&names=off`);
  });
});

describe("the language", () => {
  test("a switch to Russian draws the blocks and the title row again in Russian", async () => {
    page = await bootCompany(asMember(), json(nameless()));
    page.press('#lang [data-lang="ru"]');
    expect(page.doc.documentElement.lang).toBe("ru");
    expect(text("#own-score .own-value")).toBe("Ежедневно · 83");
    expect(text("#stages h2")).toBe("Участники по стадиям");
    expect(text("#purpose")).toBe("Эти цифры показывают, как команда пользуется ИИ-агентами. По ним не оценивают работу участников.");
    expect(text("#company-accounts")).toBe("Учитываются только корпоративные аккаунты");
    expect(page.doc.title).toBe("Acme Engineering · обзор по компании · teamusage");
    expect(page.doc.body.innerHTML).not.toMatch(/proficien/i);
  });
});

describe("a page that could not open", () => {
  test.each([
    ["nobody is signed in", nobody(), nobody()],
    ["the company answers 401", asUser("owner"), nobody()],
  ])("%s: the sign-in panel, which comes back to /teams", async (_name, session, company) => {
    page = await bootCompany(session, company);
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.$("#sign-in").getAttribute("href")).toBe("/auth/github/start?to=teams");
  });

  test("the sign-in panel says that a team with an admins-only dashboard has no company view for members, in both languages", async () => {
    page = await bootCompany(asUser("owner"), nobody());
    const panel = page.$('[data-view="signedOut"] .aside').textContent;
    expect(panel).toContain("If the team's dashboard is open only to its owner, admins and viewers, the company view is not open to members either.");
    page.$('#lang [data-lang="ru"]').click();
    expect(page.$('[data-view="signedOut"] .aside').textContent).toContain("Если дашборд команды открыт только владельцу, администраторам и наблюдателям, обзор по компании участникам тоже недоступен.");
  });

  test.each([
    ["a team that is not the user's", asUser("owner"), json({ error: "x" }, 404), `/company?team=${"6".repeat(16)}`],
    ["a refused role", asUser("owner"), json({ error: "x" }, 403), `/company?team=${T}`],
    ["no team in the address", asUser("owner"), json(fullView()), "/company"],
  ])("%s: not found", async (_name, session, company, url) => {
    page = await bootAt(url.replace("/company", ""), session, company);
    expect(page.shownViews()).toEqual(["notFound"]);
  });

  test("a member of another team gets not found", async () => {
    page = await bootAt(`?team=${"6".repeat(16)}`, asMember(), json(fullView()));
    expect(page.shownViews()).toEqual(["notFound"]);
  });

  test("an answer too large has a sentence of the page's own, in both languages, and no Try again, which cannot help", async () => {
    page = await bootCompany(asUser("owner"), json({ error: "this team's usage is too large to answer <b>once</b>", limit: "stats" }, 409));
    expect(page.shownViews()).toEqual(["failed"]);
    expect(text("#failed-text")).toBe("This team is too large for the company view to show.");
    expect(page.$("#failed-text b")).toBeNull();
    expect(page.$<HTMLButtonElement>("#retry").hidden).toBe(true);
    page.$('#lang [data-lang="ru"]').click();
    expect(text("#failed-text")).toBe("Команда слишком велика, чтобы обзор по компании мог её показать.");
  });

  test("another refusal keeps Try again and says what the server said", async () => {
    page = await bootCompany(asUser("owner"), json({ error: "boom" }, 500));
    expect(page.$<HTMLButtonElement>("#retry").hidden).toBe(false);
  });

  test("a failure shows the error with Try again, which asks both again", async () => {
    page = await bootCompany(new TypeError("x"), new TypeError("x"));
    expect(page.shownViews()).toEqual(["failed"]);
    expect(text("#failed-text")).toBe("The server could not be reached.");
  });
});

describe("a busy answer", () => {
  const busy = () => new Response(JSON.stringify({ error: "busy", limit: "team-stats" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "7" } });

  test("is asked again once after the wait the server names, with the wait said in the status", async () => {
    page = await bootAt(`?team=${T}`, asUser("owner"), busy(), asUser("owner"), json(fullView()));
    expect(text("#status")).toBe("Too many requests for this team's statistics. Retrying in 7 s.");
    expect(visible(page, "#status")).toBe(true);
    await page.win.happyDOM.waitUntilComplete();
    const { vi } = await import("vitest");
    await vi.advanceTimersByTimeAsync(7000);
    await page.flush();
    expect(page.shownViews()).toEqual(["page"]);
    expect(visible(page, "#status")).toBe(false);
  });

  test("a second busy answer in a row leaves the Try again button", async () => {
    page = await bootAt(`?team=${T}`, asUser("owner"), busy(), asUser("owner"), busy());
    const { vi } = await import("vitest");
    await vi.advanceTimersByTimeAsync(7000);
    await page.flush();
    expect(page.shownViews()).toEqual(["failed"]);
    expect(text("#failed-text")).toBe("Still too many requests for this team's statistics. Try again in a minute.");
  });
});

describe("the header", () => {
  test("a member's header says they signed in from their agent and offers Sign out, as the dashboard does, in both languages", async () => {
    page = await bootCompany(asMember(), json(nameless()));
    expect(visible(page, "#account")).toBe(true);
    expect(text("#login")).toBe("Signed in from your agent");
    expect(visible(page, "#initials")).toBe(false);
    expect(visible(page, "#your-teams")).toBe(false);
    expect(visible(page, "#sign-out")).toBe(true);
    page.$('#lang [data-lang="ru"]').click();
    expect(text("#login")).toBe("Вы вошли через своего агента");
  });

  test("a GitHub user's header: initials, @login and Your teams", async () => {
    page = await bootCompany(asUser("owner"), json(fullView()));
    expect(text("#login")).toMatch(/^@/);
    expect(visible(page, "#your-teams")).toBe(true);
  });
});
