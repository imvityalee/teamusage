import { afterEach, describe, expect, test, vi } from "vitest";
import { bootPage, json, nobody, user as githubUser, type Call, type Page, type Reply } from "../site/page.fixture.js";
import { SIGN_IN_PATH } from "../site/session.js";
import { worstCase } from "../site/worst-case.fixture.js";
import { strings } from "./strings.js";

const TOKEN = "fedcba9876543210".repeat(4);
const ADMINS_ONLY = "this team's dashboard is limited to its admins";
const NOT_VALID = "this link is no longer valid; ask your agent for a new one";

const user = (login: string) => githubUser([], login);
const noAccounts = () => new Response("not found", { status: 404 });
const opened = () => new Response(null, { status: 204 });
const refused = (error: string) => json({ error }, 403);

let page: Page | undefined;
let win: Page["win"];
let doc: Document;
let calls: Call[];
let replace: Page["replace"];
let logged: unknown[][];

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => doc.querySelector(sel) as T;
const flush = async () => {
  for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
};
const shownViews = () =>
  Array.from(doc.querySelectorAll<HTMLElement>("[data-view]"))
    .filter((el) => !el.hidden)
    .map((el) => el.dataset.view);

async function boot(hash: string, ...first: Reply[]): Promise<void> {
  page = await bootPage({ url: `/open${hash}`, html: "open.html", load: () => import("./main.js") }, first);
  ({ win, doc, calls, replace, logged } = page);
}

function press(sel: string): void {
  $(sel).click();
}

afterEach(async () => {
  await page?.close();
  page = undefined;
});

describe("the token", () => {
  test("is out of the address before the first request, and nowhere on the page or in storage afterwards", async () => {
    await boot(`#${TOKEN}`, nobody(), refused(NOT_VALID));
    expect(calls.map((c) => c.url)).toEqual(["/api/me", "/api/dashboard-link/open"]);
    for (const c of calls) expect(c.href).toBe("http://localhost:8787/open");
    expect(calls[0]?.init.body).toBeUndefined();
    expect(JSON.parse(calls[1]?.init.body as string)).toEqual({ token: TOKEN });

    expect(win.location.href).toBe("http://localhost:8787/open");
    expect(doc.documentElement.outerHTML).not.toContain(TOKEN);
    expect(doc.title).not.toContain(TOKEN);
    expect(win.localStorage.length).toBe(0);
    expect(win.sessionStorage.length).toBe(0);
    expect(doc.cookie).toBe("");
    expect(JSON.stringify(logged)).not.toContain(TOKEN);
  });

  test("a fragment that is not a token is taken out of the address too, and nothing is posted", async () => {
    await boot("#not-a-token", nobody());
    expect(win.location.href).toBe("http://localhost:8787/open");
    expect(calls.map((c) => c.url)).toEqual(["/api/me"]);
    expect(shownViews()).toEqual(["how"]);
  });
});

describe("a link given to the tab that already shows /open", () => {
  const NEW = "0123456789abcdef".repeat(4);

  test("a fragment that changes to a token loads the page again, before any request with it", async () => {
    await boot("", nobody());
    await page!.goTo(`#${NEW}`);
    expect(page!.reload).toHaveBeenCalled();
    expect(calls.map((c) => c.url)).toEqual(["/api/me"]);
    expect(JSON.stringify(logged)).not.toContain(NEW);
  });

  test("a fragment that changes to something else is left alone: no reload, no request", async () => {
    await boot("", nobody());
    await page!.goTo("#not-a-token");
    expect(page!.reload).not.toHaveBeenCalled();
    expect(calls.map((c) => c.url)).toEqual(["/api/me"]);
  });

  test("the page taking its own token out of the address does not load it again", async () => {
    await boot(`#${TOKEN}`, nobody(), refused(NOT_VALID));
    expect(page!.reload).not.toHaveBeenCalled();
  });
});

describe("each view shows its own block and hides the others", () => {
  test.each<[string, string, Reply[]]>([
    ["how", "", [nobody()]],
    ["confirm", `#${TOKEN}`, [user("bob")]],
    ["expired", `#${TOKEN}`, [nobody(), refused(NOT_VALID)]],
    ["adminsOnly", `#${TOKEN}`, [nobody(), refused(ADMINS_ONLY)]],
    ["failed", `#${TOKEN}`, [nobody(), new TypeError("Failed to fetch")]],
  ])("%s", async (view, hash, answers) => {
    await boot(hash, ...answers);
    expect(shownViews()).toEqual([view]);
  });

  test("opening", async () => {
    await boot(`#${TOKEN}`, nobody(), "pending");
    await vi.advanceTimersByTimeAsync(400);
    expect(shownViews()).toEqual(["opening"]);
  });
});

describe("opening", () => {
  test("the text is absent at 399 ms and present at 401 ms", async () => {
    await boot(`#${TOKEN}`, "pending");
    const text = $('[data-view="opening"]');
    await vi.advanceTimersByTimeAsync(399);
    expect(text.hidden).toBe(true);
    expect(shownViews()).toEqual([]);
    await vi.advanceTimersByTimeAsync(2);
    expect(text.hidden).toBe(false);
    expect(text.textContent).toBe(strings.en.opening);
  });

  test("a link that opens goes to the dashboard without drawing the text", async () => {
    await boot(`#${TOKEN}`, nobody(), opened());
    expect(replace).toHaveBeenCalledWith("/dashboard");
    expect($('[data-view="opening"]').hidden).toBe(true);
  });

  test("on a server with no accounts it goes to /", async () => {
    await boot(`#${TOKEN}`, noAccounts(), opened());
    expect(replace).toHaveBeenCalledWith("/");
  });

  test("on a server with no accounts the page shows the invite-code line instead of GitHub", async () => {
    await boot("", noAccounts());
    expect($("#code-line").hidden).toBe(false);
    expect($("#gh-line").hidden).toBe(true);
    expect($<HTMLAnchorElement>("#code-line a").getAttribute("href")).toBe("/");
  });

  test("with GitHub accounts the sign-in line links to GitHub's start", async () => {
    await boot("", nobody());
    expect($("#gh-line").hidden).toBe(false);
    expect($("#code-line").hidden).toBe(true);
    expect($<HTMLAnchorElement>("#gh-line a").getAttribute("href")).toBe(SIGN_IN_PATH);
  });
});

describe("a GitHub sign-in", () => {
  test("the question shows the whole login", async () => {
    await boot(`#${TOKEN}`, user(worstCase.login));
    expect($("#login").textContent).toBe(`@${worstCase.login}`);
  });

  test("Open as a member posts the token and goes to the dashboard", async () => {
    await boot(`#${TOKEN}`, user("bob"), opened());
    expect(calls).toHaveLength(1);
    press("#open-member");
    await flush();
    expect(calls.map((c) => c.url)).toEqual(["/api/me", "/api/dashboard-link/open"]);
    expect(replace).toHaveBeenCalledWith("/dashboard");
  });

  test("a press keeps the question on screen, its buttons disabled and busy, and a double press sends one request", async () => {
    await boot(`#${TOKEN}`, user("bob"), "pending");
    const button = $<HTMLButtonElement>("#open-member");
    press("#open-member");
    press("#open-member");
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls.map((c) => c.url)).toEqual(["/api/me", "/api/dashboard-link/open"]);
    expect(shownViews()).toEqual(["confirm"]);
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect($<HTMLButtonElement>("#stay").disabled).toBe(true);
    expect($('[data-view="opening"]').hidden).toBe(true);
  });

  test("a refused press gives the buttons back", async () => {
    await boot(`#${TOKEN}`, user("bob"), new TypeError("Failed to fetch"), "pending");
    press("#open-member");
    await flush();
    expect(shownViews()).toEqual(["failed"]);
    const retry = $<HTMLButtonElement>("#retry");
    expect(retry.disabled).toBe(false);
    expect(retry.getAttribute("aria-busy")).toBe("false");
    press("#retry");
    await flush();
    expect(shownViews()).toEqual(["failed"]);
    expect(retry.disabled).toBe(true);
  });

  test("Stay signed in with GitHub goes to the teams page and sends nothing", async () => {
    await boot(`#${TOKEN}`, user("bob"));
    press("#stay");
    await flush();
    expect(calls.map((c) => c.url)).toEqual(["/api/me"]);
    expect(replace).toHaveBeenCalledWith("/teams");
  });
});

describe("Try again", () => {
  test("after a network error sends the same token again", async () => {
    await boot(`#${TOKEN}`, nobody(), new TypeError("Failed to fetch"), opened());
    press("#retry");
    await flush();
    expect(calls.map((c) => c.url)).toEqual(["/api/me", "/api/dashboard-link/open", "/api/dashboard-link/open"]);
    expect(JSON.parse(calls[2]?.init.body as string)).toEqual({ token: TOKEN });
    expect(replace).toHaveBeenCalledWith("/dashboard");
  });

  test("when the session could not be read asks who is signed in before anything is posted", async () => {
    await boot(`#${TOKEN}`, json({ error: "internal error" }, 500), user("bob"));
    expect(shownViews()).toEqual(["failed"]);
    press("#retry");
    await flush();
    expect(calls.map((c) => c.url)).toEqual(["/api/me", "/api/me"]);
    expect(shownViews()).toEqual(["confirm"]);
  });
});

describe("the sentence of a link that did not open", () => {
  test.each<[string, Reply, string, string]>([
    ["the server could not be reached", new TypeError("Failed to fetch"), strings.en.failedText, strings.ru.failedText],
    ["the server opens links only from its own address", refused("cross-site request refused"), strings.en.wrongAddress, strings.ru.wrongAddress],
    ["another refusal", json({ error: "invalid token" }, 400), "The server refused this link: invalid token", "Сервер отклонил ссылку: invalid token"],
    ["a refusal without the server's text", new Response("<h1>Forbidden</h1>", { status: 403 }), strings.en.refusedBare, strings.ru.refusedBare],
  ])("%s: its own line, in both languages", async (_, answer, en, ru) => {
    await boot(`#${TOKEN}`, nobody(), answer);
    expect(shownViews()).toEqual(["failed"]);
    expect($("#failed-text").textContent).toBe(en);
    press('#lang [data-lang="ru"]');
    expect($("#failed-text").textContent).toBe(ru);
  });

  test("a refusal of /api/me names the refusal and its status, in both languages", async () => {
    await boot(`#${TOKEN}`, json({ error: "no" }, 429));
    expect(shownViews()).toEqual(["failed"]);
    expect($("#failed-text").textContent).toBe("The server refused the sign-in check (status 429).");
    press('#lang [data-lang="ru"]');
    expect($("#failed-text").textContent).toBe("Сервер отклонил проверку входа (код 429).");
  });

  test("the server's text is drawn as text inside the page's sentence", async () => {
    await boot(`#${TOKEN}`, nobody(), json({ error: "<b>no</b>" }, 400));
    expect($("#failed-text").textContent).toBe("The server refused this link: <b>no</b>");
    expect($("#failed-text").childElementCount).toBe(0);
  });
});

describe("language", () => {
  test("a switch redraws the view in Russian and sets <html lang>", async () => {
    await boot(`#${TOKEN}`, user(worstCase.login));
    expect(doc.documentElement.lang).toBe("en");
    press('#lang [data-lang="ru"]');
    expect(doc.documentElement.lang).toBe("ru");
    expect($('[data-view="confirm"] h1').textContent).toBe(strings.ru.confirmTitle);
    expect($("#open-member").textContent).toBe(strings.ru.openAsMember);
    expect(doc.title).toBe(strings.ru.title);
    expect($("#login").textContent).toBe(`@${worstCase.login}`);
    expect(shownViews()).toEqual(["confirm"]);
  });
});
