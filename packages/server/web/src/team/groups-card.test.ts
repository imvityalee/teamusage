import { afterEach, describe, expect, test } from "vitest";
import { json, member, nobody, type Page } from "../site/page.fixture.js";
import { BACKEND, group, groupsReply, MOBILE } from "./groups.fixture.js";
import { bodyOf, bootManaged, fill, refusal, textsOf } from "./groups-page.fixture.js";
import { bootAt, loadRequests, T, teamInfo, visible } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const names = () => textsOf(page, "#groups-card .role-line");
const subs = () => textsOf(page, "#groups-card .role-sub");
const alertOf = (sel: string) => page.doc.querySelector<HTMLElement>(`${sel} [role=alert]`);
const next = () => loadRequests("owner");

describe("who gets the card", () => {
  test.each(["owner", "admin"] as const)("%s sees the list and the form that adds a group", async (role) => {
    page = await bootManaged(teamInfo(role));
    expect(visible(page, "#groups-card")).toBe(true);
    expect(page.$("#groups-title").textContent).toBe("Groups 2");
    expect(visible(page, "#groups-card form")).toBe(true);
  });

  test("a viewer is shown no card and no list is asked for", async () => {
    page = await bootManaged(teamInfo("viewer"));
    expect(page.shownViews()).toEqual(["viewer"]);
    expect(page.doc.querySelector("#groups-card")).toBeNull();
    expect(page.calls.map((c) => c.url).some((url) => url.includes("/groups"))).toBe(false);
  });

  test("a member of the team, who has no role in it, is shown the sign-in panel and no card", async () => {
    page = await bootAt(`?team=${T}`, member("Acme"));
    expect(page.shownViews()).toEqual(["signedOut"]);
    expect(page.doc.querySelector("#groups-card")).toBeNull();
  });
});

describe("the list", () => {
  test("each group with its headcount, by name; a group without one says so", async () => {
    page = await bootManaged(teamInfo("owner"), { groups: groupsReply([MOBILE, BACKEND, group(13, "QA", 1)]) });
    expect(names()).toEqual(["Backend", "Mobile", "QA"]);
    expect(Object.fromEntries(names().map((n, i) => [n, subs()[i]]))).toEqual({ Backend: "No headcount", Mobile: "12 people", QA: "1 person" });
  });

  test("in Russian the headcount takes its three forms and the buttons name their group", async () => {
    page = await bootManaged(teamInfo("owner"), { groups: groupsReply([group(1, "А", 1), group(2, "Б", 2), group(3, "В", 5), group(4, "Г", 12), group(5, "Д")]) });
    page.$("#lang button[data-lang='ru']").click();
    expect(subs()).toEqual(["1 человек", "2 человека", "5 человек", "12 человек", "Численность не указана"]);
    expect(page.$("[data-edit='1']").getAttribute("aria-label")).toBe("Изменить группу «А»");
    expect(page.$("[data-delete='1']").getAttribute("aria-label")).toBe("Удалить группу «А»");
    expect(page.$("#groups-title").textContent).toBe("Группы 5");
  });

  test("no groups: the card says what a group is for and keeps the form", async () => {
    page = await bootManaged(teamInfo("owner"), { groups: groupsReply([], []) });
    expect(page.$("#groups-empty").textContent).toBe("No groups yet. Add one for a department or a project, then pick it for its members in the table below: the company page shows each group's stages.");
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$("#groups-empty").textContent).toContain("Групп пока нет.");
    expect(visible(page, "#groups-card form")).toBe(true);
    expect(page.doc.querySelector(".group-row")).toBeNull();
  });

  test("a list that cannot be read is told in an alert with Try again, which reads it again", async () => {
    page = await bootManaged(teamInfo("owner"), { groups: json({}, 500) }, groupsReply([MOBILE], []));
    expect(page.$("#groups-error").textContent).toBe("Could not load the groups. The server could not be reached.");
    expect(visible(page, "#groups-card form")).toBe(false);
    page.press("#groups-retry");
    await page.flush();
    expect(names()).toEqual(["Mobile"]);
    expect(visible(page, "#groups-error")).toBe(false);
  });

  test("a 401 of the list is the sign-in panel", async () => {
    page = await bootManaged(teamInfo("owner"), { groups: nobody() });
    expect(page.shownViews()).toEqual(["signedOut"]);
  });
});

describe("adding a group", () => {
  test("the name and the headcount are sent and the group joins the list; the form is emptied", async () => {
    page = await bootManaged(teamInfo("owner"), {}, json({ group: group(14, "Design", 7) }, 201));
    fill(page, "#groups-card .group-form", 0, "Design");
    fill(page, "#groups-card .group-form", 1, " 7 ");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect([page.calls[next()]?.init.method, bodyOf(page, next())]).toEqual(["POST", { name: "Design", headcount: 7 }]);
    expect(names()).toEqual(["Backend", "Design", "Mobile"]);
    expect(page.$<HTMLInputElement>("#groups-card .group-form input").value).toBe("");
  });

  test("an empty headcount is sent as none", async () => {
    page = await bootManaged(teamInfo("owner"), {}, json({ group: group(14, "Design") }, 201));
    fill(page, "#groups-card .group-form", 0, "Design");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect(bodyOf(page, next())).toEqual({ name: "Design", headcount: null });
  });

  test("a headcount that is not a number is refused in the form and nothing is sent", async () => {
    page = await bootManaged(teamInfo("owner"));
    fill(page, "#groups-card .group-form", 0, "Design");
    fill(page, "#groups-card .group-form", 1, "twelve");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect(page.calls).toHaveLength(next());
    expect(alertOf("#groups-card .group-form")?.textContent).toBe("The headcount is a whole number from 1 to 100,000.");
  });

  test.each([
    [400, "invalid name", "The name is empty or too long. Use 1 to 100 characters.", "Название пустое или слишком длинное: допустимая длина — от 1 до 100."],
    [400, "invalid headcount", "The headcount is a whole number from 1 to 100,000.", `Численность — целое число от 1 до ${new Intl.NumberFormat("ru-RU").format(100_000)}.`],
    [409, "this team has 50 groups; delete one first", "A team can have 50 groups at most. Delete one first.", "Лимит групп в команде — 50. Сначала удалите одну из них."],
    [409, "this team already has a group of that name", "A group with this name already exists.", "Группа с таким названием уже есть."],
    [403, "your role does not allow this", "Your role does not allow this.", "Ваша роль этого не позволяет."],
  ])("a refusal (%i, %s) is said in the form, in both languages; what was typed and the list stay", async (status, error, en, ru) => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(status, error));
    fill(page, "#groups-card .group-form", 0, "Mobile");
    fill(page, "#groups-card .group-form", 1, "9");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect(alertOf("#groups-card .group-form")?.textContent).toBe(en);
    expect(names()).toEqual(["Backend", "Mobile"]);
    expect(page.$<HTMLInputElement>("#groups-card .group-form input").value).toBe("Mobile");
    page.$("#lang button[data-lang='ru']").click();
    expect(alertOf("#groups-card .group-form")?.textContent).toBe(ru);
  });

  test("a refusal the page has no sentence for is said with the server's words, and a 401 is the sign-in panel", async () => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(429, "slow down"), nobody());
    fill(page, "#groups-card .group-form", 0, "Design");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect(alertOf("#groups-card .group-form")?.textContent).toBe("The server refused this request: slow down");
    page.$<HTMLButtonElement>("#groups-card .group-form button[type=submit]").click();
    await page.flush();
    expect(page.shownViews()).toEqual(["signedOut"]);
  });
});
