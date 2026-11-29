import { afterEach, describe, expect, test, vi } from "vitest";
import { json, nobody, user, member, type Page } from "../site/page.fixture.js";
import { noon } from "../site/noon.fixture.js";
import { worstCase } from "../site/worst-case.fixture.js";
import { boot, bootAt, notFound, operatorList, signedOutOk } from "./page.fixture.js";
import { strings } from "./strings.js";
import { team, teamsOf, worstTeam } from "./teams.fixture.js";

const LOGIN = "root-operator";

let page: Page;
afterEach(async () => page?.close());

const rowNames = () => [...page.doc.querySelectorAll("tbody .team-name")].map((el) => el.textContent);

describe("who is asking", () => {
  test("nobody sees the sign-in panel, whose link comes back to /operator, and no list is asked for", async () => {
    page = await boot("en", nobody());
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.$("[data-view=signedOut] h1").textContent).toBe("Sign in to open the operator page");
    expect(page.$<HTMLAnchorElement>("#sign-in").getAttribute("href")).toBe("/auth/github/start?to=operator");
    expect(page.$("#sign-in").textContent).toBe("Sign in with GitHub");
    expect(page.$("#account").hidden).toBe(true);
    expect(page.calls.map((c) => c.url)).toEqual(["/api/me"]);
  });

  test("a member's browser is not a GitHub account: it is asked to sign in, and the list is not asked for", async () => {
    page = await boot("en", member("Acme"));
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.calls.map((c) => c.url)).toEqual(["/api/me"]);
  });

  test("a 401 on the list after a 200 on /api/me shows the sign-in panel, with no team and no login on the page", async () => {
    page = await boot("en", user([], LOGIN), json({ error: "unauthorized" }, 401));
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.calls.map((c) => c.url)).toEqual(["/api/me", "/api/operator/teams"]);
    expect(page.$("#account").hidden).toBe(true);
    expect(page.doc.body.textContent).not.toContain(LOGIN);
  });

  test("a 404 on the list says the page is not for this person, with their login, a link to /teams and Sign out", async () => {
    page = await boot("en", user([], LOGIN), notFound());
    expect(page.shownViews()).toEqual(["notOperator"]);
    expect(page.$("[data-view=notOperator] h1").textContent).toBe("This page is for the operator of this service.");
    expect(page.$("#operator-login").textContent).toBe(`You are signed in as @${LOGIN}.`);
    expect(page.$<HTMLAnchorElement>("#your-teams").getAttribute("href")).toBe("/teams");
    expect(page.$("#your-teams").textContent).toBe("Your teams");
    expect(page.$("#account").hidden).toBe(false);
    expect(page.$("#login").textContent).toBe(`@${LOGIN}`);
    expect(page.$("#sign-out").hidden).toBe(false);
    expect(page.doc.querySelectorAll("tbody tr")).toHaveLength(0);
  });

  test("a 404 from /api/me is a server with no accounts, not an operator's answer: the page says it could not be reached", async () => {
    page = await boot("en", notFound());
    expect(page.shownViews()).toEqual(["failed"]);
    expect(page.$("#failed-text").textContent).toBe(strings.en.failedText);
  });
});

describe("a sign-in that did not finish", () => {
  test("?error=signin is said in the sign-in panel by a notice that is an alert, and is taken off the address", async () => {
    page = await bootAt("?error=signin", "en", nobody());
    expect(page.shownViews()).toEqual(["signedOut"]);
    const notice = page.$("#signin-notice");
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toBe("Sign-in did not finish. Try again.");
    expect(notice.getAttribute("role")).toBe("alert");
    expect(page.$("[data-view=signedOut]").contains(notice)).toBe(true);
    expect(page.win.location.href).toBe("http://localhost:8787/operator");
  });

  test("without the flag there is no notice", async () => {
    page = await boot("en", nobody());
    expect(page.$("#signin-notice").hidden).toBe(true);
  });

  test("a person who is signed in is not shown it, and the flag still leaves the address", async () => {
    page = await bootAt("?error=signin", "en", user([], LOGIN), operatorList([team(1)]));
    expect(page.shownViews()).toEqual(["list"]);
    expect(page.$("#signin-notice").hidden).toBe(true);
    expect(page.win.location.href).toBe("http://localhost:8787/operator");
  });

  test("it belongs to the sign-in panel: a failure view does not show it, and the panel brings it back after Try again", async () => {
    page = await bootAt("?error=signin", "en", json({ error: "x" }, 500), nobody());
    expect(page.shownViews()).toEqual(["failed"]);
    expect(page.$("#signin-notice").hidden).toBe(true);
    page.press("#retry");
    await page.flush();
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.$("#signin-notice").hidden).toBe(false);
  });

  test("in Russian it is the Russian sentence", async () => {
    page = await bootAt("?error=signin", "ru", nobody());
    expect(page.$("#signin-notice").textContent).toBe(strings.ru.signinFailed);
  });
});

describe("what goes wrong", () => {
  test.each([
    ["/api/me answers 500", [json({ error: "internal error" }, 500)]],
    ["/api/me cannot be reached", [new TypeError("Failed to fetch")]],
    ["the list answers 500", [user([], LOGIN), json({ error: "internal error" }, 500)]],
    ["the list cannot be reached", [user([], LOGIN), new TypeError("Failed to fetch")]],
    ["the list is not a list", [user([], LOGIN), json({ teams: "none", maxTeams: 5 })]],
    ["the list is not JSON", [user([], LOGIN), new Response("<html>", { status: 200 })]],
  ])("%s: 'could not be reached' with Try again, never the sign-in panel", async (_what, replies) => {
    page = await boot("en", ...replies);
    expect(page.shownViews()).toEqual(["failed"]);
    expect(page.$("#failed-text").textContent).toBe("The server could not be reached.");
    expect(page.doc.querySelectorAll("tbody tr")).toHaveLength(0);
  });

  test.each([403, 429, 503])("an unknown refusal (%i) is the page's own sentence with the status, not 'could not be reached'", async (status) => {
    page = await boot("en", user([], LOGIN), json({ error: "whatever the server said" }, status));
    expect(page.shownViews()).toEqual(["failed"]);
    expect(page.$("#failed-text").textContent).toBe(`The server refused the request (${status}).`);
    expect(page.doc.body.textContent).not.toContain("whatever the server said");
  });

  test.each([403, 429])("a refusal (%i) of /api/me is the page's sentence with the status, not 'could not be reached'", async (status) => {
    page = await boot("en", json({ error: "whatever the server said" }, status));
    expect(page.shownViews()).toEqual(["failed"]);
    expect(page.$("#failed-text").textContent).toBe(`The server refused the request (${status}).`);
  });

  test("Try again asks again from the start and shows the list; the sentence of the failure goes", async () => {
    page = await boot("en", json({ error: "x" }, 500), user([], LOGIN), operatorList(teamsOf(2)));
    page.press("#retry");
    await page.flush();
    expect(page.calls.map((c) => c.url)).toEqual(["/api/me", "/api/me", "/api/operator/teams"]);
    expect(page.shownViews()).toEqual(["list"]);
    expect(rowNames()).toHaveLength(2);
  });

  test("after a successful Try again focus is on the heading of the table, which can take it", async () => {
    page = await boot("en", json({ error: "x" }, 500), user([], LOGIN), operatorList(teamsOf(2)));
    const heading = page.$("#teams-title");
    expect(heading.getAttribute("tabindex")).toBe("-1");
    const focus = vi.spyOn(heading, "focus");
    page.press("#retry");
    await page.flush();
    expect(focus).toHaveBeenCalledTimes(1);
  });

  test("the first load does not move focus to the heading", async () => {
    page = await boot("en", user([], LOGIN), operatorList(teamsOf(2)));
    expect(page.doc.activeElement).not.toBe(page.$("#teams-title"));
  });

  test("when it fails again focus stays on Try again instead of falling to the page", async () => {
    page = await boot("en", json({ error: "x" }, 500), json({ error: "x" }, 500));
    const focus = vi.spyOn(page.$("#retry"), "focus");
    page.press("#retry");
    await page.flush();
    expect(page.shownViews()).toEqual(["failed"]);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  test("a refusal that follows a failure shows its own sentence in the same place", async () => {
    page = await boot("en", json({ error: "x" }, 500), user([], LOGIN), json({ error: "no" }, 403));
    page.press("#retry");
    await page.flush();
    expect(page.$("#failed-text").textContent).toBe("The server refused the request (403).");
  });
});

describe("the list", () => {
  test("the table is named by the heading of the list", async () => {
    page = await boot("en", user([], LOGIN), operatorList([team(1)]));
    const heading = page.$("[data-view=list] h1");
    expect(heading.id).toBe("teams-title");
    expect(page.$("table").getAttribute("aria-labelledby")).toBe(heading.id);
  });

  test("it shows the heading, 'n of max', the table and the pager; the page only reads", async () => {
    page = await boot("en", user([], LOGIN), operatorList([team(1), team(2), team(3)], 50));
    expect(page.shownViews()).toEqual(["list"]);
    expect(page.$("[data-view=list] h1").textContent).toBe("Teams");
    expect(page.$("#count-line").textContent).toBe("3 of 50");
    expect(rowNames()).toEqual(["Team 3", "Team 2", "Team 1"]);
    expect(page.$("#login").textContent).toBe(`@${LOGIN}`);
    expect(page.calls.map((c) => [c.init.method, c.url])).toEqual([["GET", "/api/me"], ["GET", "/api/operator/teams"]]);
    expect(page.$(".pager-range").textContent).toBe("1–3 of 3");
  });

  test("no team says so, with no table to search", async () => {
    page = await boot("en", user([], LOGIN), operatorList([], 50));
    expect(page.$("#teams-empty").textContent).toBe("No team has been created yet.");
    expect(page.$("#count-line").textContent).toBe("0 of 50");
    expect(rowNames()).toEqual([]);
  });

  test("200 teams put one page of 25 rows in the document", async () => {
    page = await boot("en", user([], LOGIN), operatorList(teamsOf(200), 5_000));
    expect(rowNames()).toHaveLength(25);
    expect(page.$("#count-line").textContent).toBe("200 of 5,000");
    expect(page.$(".pager-range").textContent).toBe("1–25 of 200");
  });

  test("a team is 'Not syncing' by the day the page was opened, 2026-11-28", async () => {
    const stale = team(1, { machines: 2, lastSyncAt: noon("2026-11-21") });
    const fresh = team(2, { machines: 2, lastSyncAt: noon("2026-11-22") });
    page = await boot("en", user([], LOGIN), operatorList([stale, fresh]));
    const rows = [...page.doc.querySelectorAll("tbody tr")];
    expect(rows.map((r) => r.querySelector(".badge.warn")?.textContent ?? null)).toEqual([null, "Not syncing"]);
  });

  test("the worst-case team is drawn as text", async () => {
    page = await boot("en", user([], LOGIN), operatorList([worstTeam(worstCase.teamName, worstCase.login)]));
    expect(rowNames()).toEqual([worstCase.teamName]);
    expect(page.doc.querySelector("tbody")?.textContent).toContain(`@${worstCase.login}`);
    expect(page.doc.querySelector("tbody")?.textContent).toContain("1,000,000");
  });

  test("a search narrows the rows and a sort reorders them, read from the document each time", async () => {
    page = await boot("en", user([], LOGIN), operatorList([team(1, { name: "Beta" }), team(2, { name: "Acme" }), team(3, { name: "Gamma" })]));
    const input = page.$<HTMLInputElement>("input[type=search]");
    input.value = "a";
    input.dispatchEvent(new page.win.Event("input", { bubbles: true }) as unknown as Event);
    expect(rowNames()).toEqual(["Gamma", "Acme", "Beta"]);
    input.value = "mm";
    input.dispatchEvent(new page.win.Event("input", { bubbles: true }) as unknown as Event);
    expect(rowNames()).toEqual(["Gamma"]);
    input.value = "";
    input.dispatchEvent(new page.win.Event("input", { bubbles: true }) as unknown as Event);
    page.press('button[data-sort="name"]');
    expect(rowNames()).toEqual(["Acme", "Beta", "Gamma"]);
  });

  test("nothing in the list links to a team's page", async () => {
    page = await boot("en", user([], LOGIN), operatorList(teamsOf(3)));
    const links = [...page.doc.querySelectorAll<HTMLAnchorElement>("[data-view=list] a")];
    expect(links).toEqual([]);
  });
});

describe("Russian", () => {
  test("the page, its title and its count are Russian; switching to English changes all of it, rows kept", async () => {
    page = await boot("ru", user([], LOGIN), operatorList(teamsOf(3), 50));
    expect(page.doc.title).toBe(strings.ru.title);
    expect(page.doc.documentElement.lang).toBe("ru");
    expect(page.$("[data-view=list] h1").textContent).toBe(strings.ru.heading);
    expect(page.$("#count-line").textContent).toBe("3 из 50");
    expect(page.$("thead th").textContent).toContain(strings.ru.colTeam);
    page.press('#lang button[data-lang="en"]');
    expect(page.doc.title).toBe(strings.en.title);
    expect(page.$("#count-line").textContent).toBe("3 of 50");
    expect(page.$("thead th").textContent).toContain(strings.en.colTeam);
    expect(rowNames()).toEqual(["Team 3", "Team 2", "Team 1"]);
  });

  test("the not-an-operator sentence is Russian, with the login", async () => {
    page = await boot("ru", user([], LOGIN), notFound());
    expect(page.$("#operator-login").textContent).toBe(strings.ru.notOperatorText.replace("{login}", LOGIN));
  });

  test("the sentence of an unknown refusal is Russian, with the status", async () => {
    page = await boot("ru", user([], LOGIN), json({ error: "x" }, 403));
    expect(page.$("#failed-text").textContent).toBe(strings.ru.refusedText.replace("{status}", "403"));
  });
});

describe("signing out", () => {
  test("it asks the server, takes every team and the login off the page, and goes to /", async () => {
    page = await boot("en", user([], LOGIN), operatorList([team(1, { name: "Secret Acme" })]), signedOutOk());
    page.press("#sign-out");
    await page.flush();
    expect(page.calls.at(-1)).toMatchObject({ url: "/api/logout", init: { method: "POST" } });
    expect(page.assign).toHaveBeenCalledExactlyOnceWith("/");
    expect(page.doc.body.textContent).not.toContain("Secret Acme");
    expect(page.doc.body.textContent).not.toContain(team(1).id);
    expect(page.doc.body.textContent).not.toContain(LOGIN);
    expect(page.doc.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(page.$("#account").hidden).toBe(true);
  });

  test("a sign-out that did not happen keeps the list, says so, and gives the button back with focus", async () => {
    page = await boot("en", user([], LOGIN), operatorList(teamsOf(2)), json({ error: "x" }, 500));
    const focus = vi.spyOn(page.$("#sign-out"), "focus");
    page.press("#sign-out");
    await page.flush();
    expect(page.shownViews()).toEqual(["list"]);
    expect(page.$("#signout-error").hidden).toBe(false);
    expect(page.$("#signout-error").textContent).toBe("Could not sign out. Try again.");
    expect(page.$<HTMLButtonElement>("#sign-out").disabled).toBe(false);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(page.assign).not.toHaveBeenCalled();
  });
});
