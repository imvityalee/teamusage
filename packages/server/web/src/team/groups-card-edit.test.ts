import { afterEach, describe, expect, test } from "vitest";
import { json, type Page } from "../site/page.fixture.js";
import { group, MOBILE } from "./groups.fixture.js";
import { bodyOf, bootManaged, fill, refusal, textsOf } from "./groups-page.fixture.js";
import { dialogButton, loadRequests, openDialogOf, T, teamInfo } from "./page.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const next = () => loadRequests("owner");
const names = () => textsOf(page, "#groups-card .role-line");
const submit = () => page.$<HTMLButtonElement>("#groups-card .group-row .group-form button[type=submit]").click();

describe("renaming a group and changing its headcount", () => {
  test("Edit opens the group's fields, filled; Save sends both and the row shows the answer, with focus back on Edit", async () => {
    page = await bootManaged(teamInfo("owner"), {}, json({ group: { ...MOBILE, name: "Mobile apps", headcount: 15 } }));
    page.$("[data-edit='11']").click();
    const inputs = [...page.doc.querySelectorAll<HTMLInputElement>("#groups-card .group-row .group-form input")];
    expect(inputs.map((input) => input.value)).toEqual(["Mobile", "12"]);
    expect(page.doc.activeElement).toBe(inputs[0]);
    fill(page, "#groups-card .group-row .group-form", 0, "Mobile apps");
    fill(page, "#groups-card .group-row .group-form", 1, "15");
    submit();
    await page.flush();
    expect([page.calls[next()]?.url, page.calls[next()]?.init.method, bodyOf(page, next())]).toEqual([`/api/teams/${T}/groups/11`, "PATCH", { name: "Mobile apps", headcount: 15 }]);
    expect(names()).toEqual(["Backend", "Mobile apps"]);
    expect(textsOf(page, "#groups-card .role-sub")).toEqual(["No headcount", "15 people"]);
    expect(page.doc.activeElement).toBe(page.$("[data-edit='11']"));
  });

  test("an emptied headcount is sent as none", async () => {
    page = await bootManaged(teamInfo("owner"), {}, json({ group: { ...MOBILE, headcount: null, headcountAt: null } }));
    page.$("[data-edit='11']").click();
    fill(page, "#groups-card .group-row .group-form", 1, "");
    submit();
    await page.flush();
    expect(bodyOf(page, next())).toEqual({ name: "Mobile", headcount: null });
  });

  test("a refused save is said in the row's form, which stays open; Cancel then leaves the group as it was", async () => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(409, "this team already has a group of that name"));
    page.$("[data-edit='11']").click();
    fill(page, "#groups-card .group-row .group-form", 0, "Backend");
    submit();
    await page.flush();
    expect(page.$("#groups-card .group-row [role=alert]").textContent).toBe("A group with this name already exists.");
    expect(names()).toEqual(["Backend"]);
    page.$<HTMLButtonElement>("[data-action=cancel-group]").click();
    expect(names()).toEqual(["Backend", "Mobile"]);
    expect(page.doc.activeElement).toBe(page.$("[data-edit='11']"));
    expect(page.calls).toHaveLength(next() + 1);
  });

  test("a group deleted meanwhile: the refusal is said, the list is read again and the form closes", async () => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(404, "group not found"), json({ groups: [group(12, "Backend")], memberGroups: [] }));
    page.$("[data-edit='11']").click();
    submit();
    await page.flush();
    expect(names()).toEqual(["Backend"]);
    expect(page.doc.querySelector("#groups-card .group-form [role=alert]:not([hidden])")).toBeNull();
    expect(page.$("#groups-notice").hidden).toBe(false);
    expect(page.$("#groups-notice").textContent).toBe("This group no longer exists. The list is up to date now.");
  });
});

describe("deleting a group", () => {
  const open = () => page.$("[data-delete='11']").click();

  test("the dialog says its members stay in the team, in both languages; Delete group sends the request and the group is gone", async () => {
    page = await bootManaged(teamInfo("owner"), {}, new Response(null, { status: 204 }));
    open();
    expect(openDialogOf(page)?.querySelector("h2")?.textContent).toBe("Delete the group Mobile?");
    expect(openDialogOf(page)?.textContent).toContain("Its members stay in the team and are left without a group.");
    dialogButton(page, "confirm").click();
    await page.flush();
    expect([page.calls[next()]?.url, page.calls[next()]?.init.method]).toEqual([`/api/teams/${T}/groups/11`, "DELETE"]);
    expect(openDialogOf(page)).toBeNull();
    expect(names()).toEqual(["Backend"]);
    expect(page.doc.activeElement).toBe(page.$("#groups-title"));
  });

  test("in Russian the dialog reads as a Russian one", async () => {
    page = await bootManaged(teamInfo("owner"));
    page.$("#lang button[data-lang='ru']").click();
    open();
    expect(openDialogOf(page)?.querySelector("h2")?.textContent).toBe("Удалить группу «Mobile»?");
    expect(openDialogOf(page)?.textContent).toContain("Участники останутся в команде, но окажутся без группы.");
    expect(dialogButton(page, "confirm").textContent).toBe("Удалить группу");
  });

  test("a refusal is said in the dialog, which stays, and the group stays", async () => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(403, "your role does not allow this"));
    open();
    dialogButton(page, "confirm").click();
    await page.flush();
    expect(openDialogOf(page)?.querySelector(".dialog-error")?.textContent).toBe("Your role does not allow this.");
    expect(names()).toEqual(["Backend", "Mobile"]);
  });

  test("a group that is already gone (404) leaves the list as the person wanted", async () => {
    page = await bootManaged(teamInfo("owner"), {}, refusal(404, "group not found"));
    open();
    dialogButton(page, "confirm").click();
    await page.flush();
    expect(openDialogOf(page)).toBeNull();
    expect(names()).toEqual(["Backend"]);
  });
});
