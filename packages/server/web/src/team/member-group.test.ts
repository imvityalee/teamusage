import { afterEach, describe, expect, test } from "vitest";
import { json, type Page } from "../site/page.fixture.js";
import { BACKEND, group, groupsReply, MOBILE } from "./groups.fixture.js";
import { bodyOf, bootManaged, refusal, textsOf } from "./groups-page.fixture.js";
import { loadRequests, T, teamInfo } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const next = () => loadRequests("admin");
const selectOf = (memberId: number) => page.$<HTMLSelectElement>(`tr[data-member-id="${memberId}"] select`);
const choose = (memberId: number, value: string) => {
  selectOf(memberId).value = value;
  selectOf(memberId).dispatchEvent(new page.win.Event("change", { bubbles: true }) as unknown as Event);
};
const optionsOf = (memberId: number) => [...selectOf(memberId).options].map((o) => [o.value, o.textContent]);
/** The groups read when the page opens, with person 2 in Mobile; a reply is used once, so each test makes its own. */
const inMobile = () => ({ groups: groupsReply([MOBILE, BACKEND], [{ memberId: 2, groupId: 11 }]) });

describe("who gets the choice", () => {
  test.each(["owner", "admin"] as const)("%s sees each member's group, with No group as a choice and every group of the team", async (role) => {
    page = await bootManaged(teamInfo(role), inMobile());
    expect(page.$("#members-table th.group-col").textContent).toBe("Group");
    expect(optionsOf(1)).toEqual([["", "No group"], ["12", "Backend"], ["11", "Mobile"]]);
    expect([1, 2, 3].map((id) => selectOf(id).value)).toEqual(["", "11", ""]);
    expect(selectOf(2).getAttribute("aria-label")).toBe("Group of Person 0002");
  });

  test("a viewer has no table and so no choice", async () => {
    page = await bootManaged(teamInfo("viewer"));
    expect(page.doc.querySelector(".group-select")).toBeNull();
  });

  test("in Russian the head and the choices are Russian", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile());
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$("#members-table th.group-col").textContent).toBe("Группа");
    expect(optionsOf(1)[0]).toEqual(["", "Без группы"]);
    expect(selectOf(1).getAttribute("aria-label")).toBe("Группа участника Person 0001");
  });
});

describe("the order of the groups", () => {
  test("groups are listed by the language's own order: small letters with capitals, Ё after Е, not by code unit", async () => {
    const names = ["Zeta", "Ёлка", "alpha", "Яр", "Бета"];
    page = await bootManaged(teamInfo("admin"), { groups: groupsReply(names.map((name, i) => group(20 + i, name)), []) });
    expect(optionsOf(1).map(([, name]) => name)).toEqual(["No group", "alpha", "Zeta", "Бета", "Ёлка", "Яр"]);
  });
});

describe("choosing a group", () => {
  test("the choice is saved with the member's PATCH and kept; focus stays on the list", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile(), json({ member: { id: 1, groupId: 12 } }));
    choose(1, "12");
    await page.flush();
    expect([page.calls[next()]?.url, page.calls[next()]?.init.method, bodyOf(page, next())]).toEqual([`/api/teams/${T}/members/1`, "PATCH", { groupId: 12 }]);
    expect(selectOf(1).value).toBe("12");
    expect(selectOf(1).disabled).toBe(false);
    expect(page.doc.activeElement).toBe(selectOf(1));
    expect(page.$("#member-group-error").hidden).toBe(true);
  });

  test("No group sends null", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile(), json({ member: { id: 2, groupId: null } }));
    choose(2, "");
    await page.flush();
    expect(bodyOf(page, next())).toEqual({ groupId: null });
    expect(selectOf(2).value).toBe("");
  });

  test.each([
    [404, "member not found", "This member is no longer in the team.", "Этого участника больше нет в команде."],
    [404, "group not found", "This group no longer exists. The list is up to date now.", "Такой группы больше нет. Список обновлён."],
    [403, "your role does not allow this", "Your role does not allow this.", "Ваша роль этого не позволяет."],
  ])("a refusal (%i, %s) is said in the card, in either language, and the old group is back in the list", async (status, error, en, ru) => {
    for (const [lang, text] of [["en", en], ["ru", ru]] as const) {
      page = await bootManaged(teamInfo("admin"), inMobile(), refusal(status, error), inMobile().groups);
      page.$(`#lang button[data-lang='${lang}']`).click();
      choose(2, "12");
      await page.flush();
      expect(selectOf(2).value).toBe("11");
      expect(page.$("#member-group-error").textContent).toBe(text);
      expect(page.$("#member-group-error").hidden).toBe(false);
      await page.close();
    }
  });

  test("a refusal said in one language is not left standing in the other", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile(), refusal(403, "your role does not allow this"));
    choose(2, "12");
    await page.flush();
    page.$("#lang button[data-lang='ru']").click();
    expect(page.$("#member-group-error").hidden).toBe(true);
  });

  test("a 401 is the sign-in panel", async () => {
    page = await bootManaged(teamInfo("admin"), {}, json({ error: "unauthorized" }, 401));
    choose(1, "11");
    await page.flush();
    expect(page.shownViews()).toEqual(["signedOut"]);
  });

  test("a group added in the card is offered at once, and a group deleted there leaves its members without one", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile(), new Response(null, { status: 204 }));
    page.$("[data-delete='11']").click();
    (page.doc.querySelector("dialog[open] [data-action=confirm]") as HTMLButtonElement).click();
    await page.flush();
    expect(optionsOf(1).map(([value]) => value)).toEqual(["", "12"]);
    expect(selectOf(2).value).toBe("");
    expect(textsOf(page, ".group-select option").length).toBe(6);
  });
});

describe("a group list that was drawn again while the save was out", () => {
  test("the answer of a save that worked is shown, though the list it was made in is gone", async () => {
    let answer!: (r: Response) => void;
    page = await bootManaged(teamInfo("admin"), inMobile(), new Promise<Response>((resolve) => (answer = resolve)));
    choose(2, "12");
    page.$("#lang button[data-lang='ru']").click(); // the members table is drawn again: a new list, still holding the old group
    expect(selectOf(2).value).toBe("11");
    answer(json({ member: { id: 2, groupId: 12 } }));
    await page.flush();
    expect(selectOf(2).value).toBe("12");
  });

  test("a group that is gone is said, and the list is read again", async () => {
    page = await bootManaged(teamInfo("admin"), inMobile(), refusal(404, "group not found"), groupsReply([BACKEND], [{ memberId: 2, groupId: null }]));
    choose(2, "11");
    await page.flush();
    expect(page.calls[next() + 1]?.url).toBe(`/api/teams/${T}/groups`);
    expect(optionsOf(2).map(([value]) => value)).toEqual(["", "12"]);
    expect(page.$("#member-group-error").textContent).toBe("This group no longer exists. The list is up to date now.");
  });
});
