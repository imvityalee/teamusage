import { afterEach, describe, expect, test } from "vitest";
import { json, nobody, type Page } from "../site/page.fixture.js";
import { refusal } from "./groups-page.fixture.js";
import { bootTeam, loadRequests, T, teamInfo, teamReply, visible } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const next = () => loadRequests("owner");
const setting = (field: string) => `#company-settings [data-setting=${field}]`;
const press = (field: string, value: string) => page.$(`${setting(field)} button[data-value=${value}]`).click();
const pressed = (field: string) => [...page.doc.querySelectorAll(`${setting(field)} button`)].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
const sentence = (field: string) => page.$(`${setting(field)} .card-note`).textContent;

describe("who gets the settings", () => {
  test("the owner sees both, inside the dashboard access card", async () => {
    page = await bootTeam(teamInfo("owner"));
    expect(page.$("#access-card #company-settings")).not.toBeNull();
    expect(page.$(`${setting("stageNames")} h3`).textContent).toBe("Who sees stages by name");
    expect(page.$(`${setting("scoreAccounts")} h3`).textContent).toBe("Which accounts count");
    expect(visible(page, "#company-settings")).toBe(true);
  });

  test("an admin has the access card without them", async () => {
    page = await bootTeam(teamInfo("admin"));
    expect(page.doc.querySelector("#company-settings")).toBeNull();
    expect(page.doc.querySelector("#access-card")).not.toBeNull();
  });
});

describe("what each choice says", () => {
  test.each([
    ["admins", "Admins only", "Members see only their own stage and usage score. The owner, admins and viewers see everyone's, by name. Members still see everyone's token usage by name on the dashboard, unless the dashboard is limited to admins."],
    ["members", "Members too", "Members see everyone's stage and usage score by name, as the owner, admins and viewers do."],
  ] as const)("names: %s", async (value, name, text) => {
    page = await bootTeam(teamInfo("owner", { stageNames: value }));
    expect([pressed("stageNames"), sentence("stageNames")]).toEqual([[name], text]);
  });

  test.each([
    ["all", "All accounts", "Usage on every account counts toward the usage score, personal accounts too."],
    ["company", "Company accounts only", "Only usage on company accounts counts. Usage that has no account label is left out of the score."],
  ] as const)("accounts: %s", async (value, name, text) => {
    page = await bootTeam(teamInfo("owner", { scoreAccounts: value }));
    expect([pressed("scoreAccounts"), sentence("scoreAccounts")]).toEqual([[name], text]);
  });

  test("in Russian the admins-only text says the same, with the dashboard's names", async () => {
    page = await bootTeam(teamInfo("owner", { stageNames: "admins" }));
    page.$("#lang button[data-lang='ru']").click();
    expect(sentence("stageNames")).toBe("Участники видят только свою стадию и свой балл использования. Владелец, администраторы и наблюдатели видят стадии всех по именам. Расход токенов по именам участники по-прежнему видят на дашборде, если он не ограничен администраторами.");
  });

  test("in Russian", async () => {
    page = await bootTeam(teamInfo("owner", { stageNames: "members", scoreAccounts: "company" }));
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$(`${setting("stageNames")} h3`).textContent).toBe("Кто видит стадии по именам");
    expect([pressed("stageNames"), pressed("scoreAccounts")]).toEqual([["И участники"], ["Только корпоративные аккаунты"]]);
    expect(sentence("scoreAccounts")).toContain("Расход без метки аккаунта в балл не входит.");
  });

  test("a team whose answer leaves them out shows the server's defaults", async () => {
    const { stageNames, scoreAccounts, ...bare } = teamInfo("owner");
    page = await bootTeam({ ...bare, stageNames: undefined, scoreAccounts: undefined });
    expect([pressed("stageNames"), pressed("scoreAccounts"), stageNames, scoreAccounts]).toEqual([["Admins only"], ["All accounts"], "admins", "all"]);
  });
});

describe("choosing", () => {
  test.each([
    ["stageNames", "members", { stageNames: "members" }],
    ["scoreAccounts", "company", { scoreAccounts: "company" }],
  ] as const)("%s: the choice is sent alone and the card shows the server's answer", async (field, value, body) => {
    page = await bootTeam(teamInfo("owner"), teamReply(teamInfo("owner", body)));
    page.$(`${setting(field)} button[data-value=${value}]`).focus();
    press(field, value);
    await page.flush();
    const call = page.calls[next()];
    expect([call?.url, call?.init.method, JSON.parse(String(call?.init.body))]).toEqual([`/api/teams/${T}`, "PATCH", body]);
    expect(pressed(field)).toEqual([page.$(`${setting(field)} button[data-value=${value}]`).textContent]);
    expect(page.doc.activeElement).toBe(page.$(`${setting(field)} button[data-value=${value}]`));
  });

  test("the choice already made sends nothing", async () => {
    page = await bootTeam(teamInfo("owner"));
    press("stageNames", "admins");
    await page.flush();
    expect(page.calls).toHaveLength(next());
  });

  test("a refusal is said under the setting, in both languages, and the old choice stays", async () => {
    page = await bootTeam(teamInfo("owner"), refusal(403, "your role does not allow this"));
    press("scoreAccounts", "company");
    await page.flush();
    expect(page.$(`${setting("scoreAccounts")} [role=alert]`).textContent).toBe("The server refused this request: your role does not allow this");
    expect(pressed("scoreAccounts")).toEqual(["All accounts"]);
    expect(visible(page, `${setting("stageNames")} [role=alert]`)).toBe(false);
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$(`${setting("scoreAccounts")} [role=alert]`).textContent).toBe("Сервер отклонил запрос: your role does not allow this");
  });

  test("an answer that is not a team is said as unreadable", async () => {
    page = await bootTeam(teamInfo("owner"), json({ team: { id: T } }));
    press("stageNames", "members");
    await page.flush();
    expect(page.$(`${setting("stageNames")} [role=alert]`).textContent).toBe("The server's answer could not be read.");
    expect(pressed("stageNames")).toEqual(["Admins only"]);
  });

  test("a 401 is the sign-in panel", async () => {
    page = await bootTeam(teamInfo("owner"), nobody());
    press("stageNames", "members");
    await page.flush();
    expect(page.shownViews()).toEqual(["signedOut"]);
  });

  test("a second press while one is out sends nothing more", async () => {
    page = await bootTeam(teamInfo("owner"), "pending");
    press("stageNames", "members");
    press("stageNames", "members");
    press("scoreAccounts", "company");
    await page.flush();
    expect(page.calls).toHaveLength(next() + 2);
  });
});
