import { CLAUDE_PLANS, CODEX_PLANS } from "@teamusage/shared";
import { afterEach, describe, expect, test } from "vitest";
import { json, type Page } from "../site/page.fixture.js";
import { pricesReply } from "./groups.fixture.js";
import { bodyOf, bootManaged, fill, refusal, textsOf } from "./groups-page.fixture.js";
import { loadRequests, T, teamInfo, visible } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const next = () => loadRequests("owner");
const labels = () => textsOf(page, "#prices-card .price-plan");
const inputs = () => [...page.doc.querySelectorAll<HTMLInputElement>("#prices-card .price-row input")];
const type = (n: number, value: string) => fill(page, "#prices-card", n, value);
const save = async () => {
  page.$<HTMLButtonElement>("#prices-card button[type=submit]").click();
  await page.flush();
};
const ALL_PLANS = [...CLAUDE_PLANS.map((p) => `claude:${p}`), ...CODEX_PLANS.map((p) => `codex:${p}`)];

describe("who gets the card", () => {
  test("the owner sees a row for each plan the usage names, with its unit and the line that says the prices are typed in", async () => {
    page = await bootManaged(teamInfo("owner"));
    expect(labels()).toEqual(["Claude Team Premium", "Claude Team Standard"]);
    expect(textsOf(page, "#prices-card .price-unit")).toEqual(["US dollars a month", "US dollars a month"]);
    expect(page.$("#prices-card .card-note").textContent).toContain("Type in what the team pays a month for a seat on each plan");
    expect(page.$("#prices-card .card-note").textContent).toContain("estimate");
    expect(inputs().map((input) => input.placeholder)).toEqual(["Not set", "Not set"]);
  });

  test.each(["admin", "viewer"] as const)("%s is given no card, and no price is asked for", async (role) => {
    page = await bootManaged(teamInfo(role));
    expect(page.doc.querySelector("#prices-card")).toBeNull();
    expect(page.calls.some((c) => c.url.includes("seat-prices") || c.url.includes("/api/company"))).toBe(false);
  });

  test("in Russian the card is Russian", async () => {
    page = await bootManaged(teamInfo("owner"));
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$("#prices-title").textContent).toBe("Цены подписок");
    expect(textsOf(page, "#prices-card .price-unit")[0]).toBe("долларов США в месяц");
    expect(page.$("#prices-card .card-note").textContent).toContain("Введите, сколько команда платит в месяц");
    expect(page.$<HTMLButtonElement>("#prices-card button[type=submit]").textContent).toBe("Сохранить цены");
  });
});

describe("the rows", () => {
  test("a plan with a price that the usage no longer names is still listed, with its price; the usage's plans come first", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: pricesReply([{ planKey: "claude:max_5x", usdMonth: 100 }]) });
    expect(labels()).toEqual(["Claude Team Premium", "Claude Team Standard", "Claude Max 5x"]);
    expect(inputs().map((input) => input.value)).toEqual(["", "", "100"]);
  });

  test("13 plans are 13 rows, each with its own field", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: pricesReply([], ALL_PLANS) });
    expect(inputs()).toHaveLength(13);
    expect(new Set(inputs().map((input) => input.id)).size).toBe(13);
  });

  test("no plans at all: the card says so and has no form", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: pricesReply([], []) });
    expect(page.$("#prices-empty").textContent).toBe("No plans yet. A plan appears here the month after usage first arrives on it.");
    expect(visible(page, "#prices-card form")).toBe(false);
  });

  test("an answer without plans lists the priced plans alone; the plans come from the prices route and the card asks nothing else", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: json({ prices: [{ planKey: "claude:pro", usdMonth: 20 }] }) });
    expect(labels()).toEqual(["Claude Pro"]);
    expect(page.calls.some((c) => c.url.includes("/api/company"))).toBe(false);
  });

  test("prices that cannot be read: an alert and Try again, which reads them again", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: refusal(403, "your role does not allow this") }, pricesReply());
    expect(page.$("#prices-error").textContent).toBe("Could not load the prices. The server refused this request: your role does not allow this");
    page.press("#prices-retry");
    await page.flush();
    expect(labels()).toEqual(["Claude Team Premium", "Claude Team Standard"]);
    expect(visible(page, "#prices-error")).toBe(false);
  });
});

describe("saving", () => {
  test("the whole list is sent, a row left empty has no price, and the card says the prices are saved", async () => {
    page = await bootManaged(teamInfo("owner"), {}, pricesReply([{ planKey: "claude:team_premium", usdMonth: 30 }]));
    type(0, "30");
    await save();
    const call = page.calls[next()];
    expect([call?.url, call?.init.method, bodyOf(page, next())]).toEqual([`/api/teams/${T}/seat-prices`, "PUT", { prices: [{ planKey: "claude:team_premium", usdMonth: 30 }] }]);
    expect(page.$("#prices-saved").textContent).toBe("Prices saved.");
    expect(inputs().map((input) => input.value)).toEqual(["30", ""]);
  });

  test("a price of 0 and one of 100,000 are sent; a comma is a decimal point", async () => {
    page = await bootManaged(teamInfo("owner"), { prices: pricesReply([], ["claude:pro", "claude:max_5x", "claude:max_20x"]) }, pricesReply());
    type(0, "0");
    type(1, "100000");
    type(2, "12,5");
    await save();
    expect(bodyOf(page, next())).toEqual({
      prices: [
        { planKey: "claude:pro", usdMonth: 0 },
        { planKey: "claude:max_5x", usdMonth: 100000 },
        { planKey: "claude:max_20x", usdMonth: 12.5 },
      ],
    });
  });

  test.each(["100001", "-5", "abc", "1e3", "12.345"])("%s is refused in the card and nothing is sent", async (typed) => {
    page = await bootManaged(teamInfo("owner"));
    type(0, typed);
    await save();
    expect(page.calls).toHaveLength(next());
    expect(page.$("#prices-error").textContent).toBe("A price is a number from 0 to 100,000 US dollars.");
  });

  test.each([
    ["invalid usdMonth", "A price is a number from 0 to 100,000 US dollars."],
    ["a plan is listed twice", "The server refused this request: a plan is listed twice"],
  ])("the server's refusal %j is said in the card, and what was typed stays", async (error, text) => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(400, error));
    type(1, "9");
    await save();
    expect(page.$("#prices-error").textContent).toBe(text);
    expect(inputs().map((input) => input.value)).toEqual(["", "9"]);
    expect(page.$("#prices-saved").textContent).toBe("");
  });

  test("the sentence of a refusal changes with the language", async () => {
    page = await bootManaged(teamInfo("owner"));
    type(0, "100001");
    await save();
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$("#prices-error").textContent).toBe(`Цена — число от 0 до ${new Intl.NumberFormat("ru-RU").format(100_000)}, в долларах США.`);
  });

  test("a 401 is the sign-in panel", async () => {
    page = await bootManaged(teamInfo("owner"), {}, json({ error: "unauthorized" }, 401));
    type(0, "5");
    await save();
    expect(page.shownViews()).toEqual(["signedOut"]);
  });
});
