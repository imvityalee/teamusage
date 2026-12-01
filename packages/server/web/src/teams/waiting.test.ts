import { afterEach, describe, expect, test } from "vitest";
import { json, type Page } from "../site/page.fixture.js";
import { boot } from "./page.fixture.js";
import { strings } from "./strings.js";

/** The waiting view: a GitHub account the server will not let create a team yet (the contact is always an example.com address). */

const CONTACT = "owner@example.com";
const LOGIN = "acme-admin";
const GITHUB_ID = 9_104_227;
const OWNER = { id: "1111111111111111", name: "Acme", role: "owner" as const };
const VIEWER = { id: "2222222222222222", name: "Zed", role: "viewer" as const };

/** `/api/me` for a person who may not create a team. */
const unlisted = (teams: { id: string; name: string; role: "owner" | "admin" | "viewer" }[], over: { login?: string; contact?: string | null } = {}) =>
  json({
    kind: "user",
    githubId: GITHUB_ID,
    login: over.login ?? LOGIN,
    teams: teams.map((t) => ({ ...t, dashboardAccess: "members" })),
    mayCreateTeam: false,
    betaContact: over.contact === undefined ? CONTACT : over.contact,
  });

const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k]));

let page: Page;
afterEach(async () => page?.close());

/** The parts of the write-to-us address: the recipient and the headers, each decoded, plus the raw address. */
function mail() {
  const href = page.$<HTMLAnchorElement>("#waiting-write").getAttribute("href") ?? "";
  const [to = "", query = ""] = href.replace(/^mailto:/, "").split("?");
  const params = new URLSearchParams(query);
  return { href, to: decodeURIComponent(to), headers: [...params.keys()], subject: params.get("subject"), body: params.get("body") };
}

describe("who sees it", () => {
  test("a person who may not create and has no team sees the view in place of the form", async () => {
    page = await boot("", unlisted([]));
    expect(page.shownViews()).toEqual(["waiting"]);
    expect(page.$("#waiting-who").textContent).toBe(`Signed in with GitHub as ${LOGIN}`);
    expect(page.doc.querySelector('[data-view="waiting"] h1')?.textContent).toBe(strings.en.waitingTitle);
    expect(page.$("#waiting-text").textContent).toBe(strings.en.waitingText);
  });

  test("a person with one team who asks for #new sees it, and Back to your teams leads to the list", async () => {
    page = await boot("#new", unlisted([OWNER]));
    expect(page.shownViews()).toEqual(["waiting"]);
    expect(page.$("#waiting-back").hidden).toBe(false);
    expect(page.$("#waiting-back a").getAttribute("href")).toBe("#all");
    await page.goTo("#all");
    expect(page.shownViews()).toEqual(["list"]);
  });

  test("Back to your teams is not offered to a person with no team", async () => {
    page = await boot("", unlisted([]));
    expect(page.$("#waiting-back").hidden).toBe(true);
  });

  test("a person who may create, an older server's answer included, still sees the form", async () => {
    page = await boot("", json({ kind: "user", githubId: GITHUB_ID, login: LOGIN, teams: [], mayCreateTeam: true }));
    expect(page.shownViews()).toEqual(["create"]);
    await page.close();
    page = await boot("", json({ kind: "user", githubId: GITHUB_ID, login: LOGIN, teams: [] }));
    expect(page.shownViews()).toEqual(["create"]);
  });
});

describe("the address that writes to us", () => {
  test("is a real link whose recipient is exactly the contact and whose subject and body hold exactly the login and the id", async () => {
    page = await boot("", unlisted([]));
    const link = page.$<HTMLAnchorElement>("#waiting-write");
    expect(link.tagName).toBe("A");
    expect(link.className).toBe("btn primary");
    expect(link.textContent).toBe(strings.en.waitingWrite);
    const { to, headers, subject, body } = mail();
    expect(to).toBe(CONTACT);
    expect(headers).toEqual(["subject", "body"]);
    expect(subject).toBe(fill(strings.en.mailSubject, { login: LOGIN }));
    expect(body).toBe(fill(strings.en.mailBody, { login: LOGIN, id: GITHUB_ID }));
    expect(body).toContain(`${GITHUB_ID}`);
  });

  test("the address is also shown as text, for a person with no mail program", async () => {
    page = await boot("", unlisted([]));
    expect(page.$("#waiting-address").textContent).toBe(CONTACT);
  });

  test.each([
    ["a header after the subject", "a&cc=x@example.com", CONTACT],
    ["a second recipient", "a,x@example.com", CONTACT],
    ["every reserved character", "a?bcc=x&b=y#z%41", CONTACT],
    ["a line break and markup", "a\r\nBcc: x@example.com<img src=x>", CONTACT],
    ["a contact that holds them too", LOGIN, "a@example.com?bcc=x&cc=y#%0A<i>"],
  ])("%s in the login or the contact adds no header, no recipient and no markup", async (_what, login, contact) => {
    page = await boot("", unlisted([], { login, contact }));
    const { href, to, headers, subject, body } = mail();
    expect(href.match(/\?/g)).toHaveLength(1);
    expect(href.match(/&/g)).toHaveLength(1);
    expect(href).not.toMatch(/[#<>\s]/);
    expect(to).toBe(contact);
    expect(headers).toEqual(["subject", "body"]);
    expect(subject).toBe(fill(strings.en.mailSubject, { login }));
    expect(body).toBe(fill(strings.en.mailBody, { login, id: GITHUB_ID }));
    expect(page.$("#waiting-who").textContent).toBe(`Signed in with GitHub as ${login}`);
    expect(page.$("#waiting-address").textContent).toBe(contact);
    expect(page.doc.querySelector('[data-view="waiting"] img, [data-view="waiting"] i')).toBeNull();
  });
});

describe("no contact", () => {
  test("neither the button nor the address is drawn, and the second wording is shown", async () => {
    page = await boot("", unlisted([], { contact: null }));
    expect(page.shownViews()).toEqual(["waiting"]);
    expect(page.$("#waiting-actions").hidden).toBe(true);
    expect(page.$("#waiting-write").getAttribute("href")).toBeNull();
    expect(page.$("#waiting-address").hidden).toBe(true);
    expect(page.$("#waiting-address").textContent).toBe("");
    expect(page.$("#waiting-text").textContent).toBe(strings.en.waitingTextNoContact);
  });
});

describe("language", () => {
  test("a switch redraws every text of the view, the mail's subject and body included", async () => {
    page = await boot("", unlisted([OWNER]));
    await page.goTo("#new");
    page.press('#lang [data-lang="ru"]');
    expect(page.$("#waiting-who").textContent).toBe(fill(strings.ru.signedInAs, { login: LOGIN }));
    expect(page.doc.querySelector('[data-view="waiting"] h1')?.textContent).toBe(strings.ru.waitingTitle);
    expect(page.$("#waiting-text").textContent).toBe(strings.ru.waitingText);
    expect(page.$("#waiting-write").textContent).toBe(strings.ru.waitingWrite);
    expect(page.$("#waiting-back a").textContent).toBe(strings.ru.backToTeams);
    const { to, subject, body } = mail();
    expect(to).toBe(CONTACT);
    expect(subject).toBe(fill(strings.ru.mailSubject, { login: LOGIN }));
    expect(body).toBe(fill(strings.ru.mailBody, { login: LOGIN, id: GITHUB_ID }));
  });

  test("the second wording is redrawn too", async () => {
    page = await boot("", unlisted([], { contact: null }));
    page.press('#lang [data-lang="ru"]');
    expect(page.$("#waiting-text").textContent).toBe(strings.ru.waitingTextNoContact);
  });
});

describe("the list's link for a person who may not create", () => {
  test("says how to add a team in both languages and leads to the waiting view", async () => {
    page = await boot("", unlisted([OWNER, VIEWER]));
    expect(page.shownViews()).toEqual(["list"]);
    expect(page.$("#create-link").textContent).toBe("How to add a team");
    page.press('#lang [data-lang="ru"]');
    expect(page.$("#create-link").textContent).toBe("Как добавить команду");
    expect(page.$("#create-link").getAttribute("href")).toBe("#new");
    await page.goTo("#new");
    expect(page.shownViews()).toEqual(["waiting"]);
  });

  test("a person who may create keeps 'Create a team'", async () => {
    page = await boot("", json({ kind: "user", githubId: GITHUB_ID, login: LOGIN, teams: [OWNER, VIEWER].map((t) => ({ ...t, dashboardAccess: "members" })), mayCreateTeam: true }));
    expect(page.$("#create-link").textContent).toBe("Create a team");
  });

  test("at the most owned teams the link is still gone", async () => {
    const five = [1, 2, 3, 4, 5].map((n) => ({ id: `${n}`.repeat(16), name: `T${n}`, role: "owner" as const }));
    page = await boot("", unlisted(five));
    expect(page.$("#create-link").hidden).toBe(true);
  });
});
