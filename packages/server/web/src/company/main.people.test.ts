import { afterEach, describe, expect, test } from "vitest";
import { json, type Page } from "../site/page.fixture.js";
import { emptyView, fullView, nameless, onlyMe, TO } from "./company.fixture.js";
import { asMember, asUser, bootCompany, T, visible } from "./page.fixture.js";
import { evidenceOf, ownerNoNames, ownerView } from "./people.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const blocks = () => ["#own-score", "#own-evidence", "#tiles", "#stages", "#trend", "#groups", "#people", "#attention", "#seats", "#empty"].filter((sel) => visible(page, sel) && page.$(sel).childElementCount > 0);
const dialog = () => page.doc.querySelector("dialog[open]") as HTMLDialogElement | null;
const slotText = (id: string) => page.$(`#${id}`).textContent;

describe("what each asker sees", () => {
  test("an owner with names shown: every block in order, the people table, the two lists, the seats", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    expect(blocks()).toEqual(["#tiles", "#stages", "#trend", "#groups", "#people", "#attention", "#seats"]);
    expect([...page.doc.querySelectorAll("#people tbody tr")]).toHaveLength(3);
    expect(page.doc.querySelectorAll("#attention .attention-group")).toHaveLength(2);
    expect(page.doc.querySelectorAll("#seats tbody tr")).toHaveLength(3);
    expect(slotText("howto-slot")).toBe("How this is counted");
    expect(slotText("report-slot")).toBe("Download the report");
    expect(slotText("names-slot")).toBe("Hide names");
  });

  test("the long people table comes after the short blocks, so the attention list and the seats are not under hundreds of rows", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    const order = [...page.$(".company").children].map((el) => el.id).filter((id) => id !== "" && visible(page, `#${id}`));
    expect(order).toEqual(["tiles", "stages", "trend", "groups", "attention", "seats", "people"]);
  });

  test("every table's scroller can be reached and scrolled from the keyboard, and is named after its block", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    const scrollers = [...page.doc.querySelectorAll<HTMLElement>(".company .scroll")];
    expect(scrollers.map((s) => [s.getAttribute("tabindex"), s.getAttribute("role"), s.getAttribute("aria-label")])).toEqual([
      ["0", "region", "Groups"],
      ["0", "region", "Seats"],
      ["0", "region", "People"],
    ]);
  });

  test("an owner who arrived with names=off: no name anywhere, the two counts, no people table, a switch to show names again", async () => {
    page = await bootCompany(asUser("owner"), json(ownerNoNames()), "&names=off");
    expect(page.calls[1]?.url).toBe(`/api/company?team=${T}&to=${TO}&names=off`);
    expect(blocks()).toEqual(["#tiles", "#stages", "#trend", "#groups", "#attention", "#seats"]);
    expect([...page.doc.querySelectorAll("#attention li")].map((li) => li.textContent)).toEqual(["1 person not seen for more than 7 days", "1 person not seen for more than 30 days"]);
    expect(slotText("names-slot")).toBe("Show names");
    expect(page.doc.body.textContent).not.toMatch(/Aibek|Zhanna|Ali\b/);
  });

  test("a member of a team that shows numbers but no names: no people, no lists, no seats, no switch; their own evidence under their score", async () => {
    const view = { ...nameless(), me: { ...nameless().me!, evidence: evidenceOf({ memberId: 4 }) } };
    page = await bootCompany(asMember(), json(view));
    expect(blocks()).toEqual(["#own-score", "#own-evidence", "#tiles", "#stages", "#trend", "#groups"]);
    expect(slotText("names-slot")).toBe("");
    expect(page.$("#own-evidence h2").textContent).toBe("How the score is added up");
    expect(page.calls.map((c) => c.url).filter((u) => u.includes("evidence"))).toEqual([]);
  });

  test("a member's answer with no trend columns draws no trend block, and one with no tiles shows the own score with the sentence", async () => {
    page = await bootCompany(asMember(), json({ ...nameless(), trend: [] }));
    expect(blocks()).not.toContain("#trend");
    await page.close();
    page = await bootCompany(asMember(), json(onlyMe()));
    expect(page.$("#own-score .own-only").textContent).toBe("The team's figures appear here once at least three people are connected.");
  });

  test("a member who arrives with names=off has no switch: it would show the same page", async () => {
    page = await bootCompany(asMember(), json(nameless()), "&names=off");
    expect(slotText("names-slot")).toBe("");
  });

  test("a member of a team limited to admins: only their own score and its evidence, no report, no switch; the 'how this is counted' link stays", async () => {
    page = await bootCompany(asMember(), json(onlyMe()));
    expect(blocks()).toEqual(["#own-score", "#own-evidence"]);
    expect(slotText("report-slot")).toBe("");
    expect(slotText("names-slot")).toBe("");
    expect(slotText("howto-slot")).toBe("How this is counted");
  });

  test("an empty team: the empty state only, and no report to download", async () => {
    page = await bootCompany(asUser("owner"), json(emptyView()));
    expect(blocks()).toEqual(["#empty"]);
    expect(slotText("report-slot")).toBe("");
  });

  test("changing the language repaints the new blocks and the slots, and keeps the table's order", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()));
    (page.$("#people button[data-sort=score]") as HTMLElement).click();
    page.$('#lang [data-lang="ru"]').click();
    expect(page.$("#people h2").textContent).toBe("Участники");
    expect(page.$("#attention h2").textContent).toBe("Требуют внимания");
    expect(page.$("#seats h2").textContent).toBe("Подписки");
    expect([...page.doc.querySelectorAll("#people .person-name")].map((b) => b.textContent)).toEqual(["Aibek Sadykov", "Zhanna Omar", "Ali"]);
    expect(slotText("howto-slot")).toBe("Как это считается");
    expect(slotText("report-slot")).toBe("Скачать отчёт");
    expect(slotText("names-slot")).toBe("Скрыть имена");
  });
});

describe("the names switch", () => {
  test("hides names by reloading with names=off kept in the address, and shows them by taking it out", async () => {
    page = await bootCompany(asUser("owner"), json(ownerView()), `&to=${TO}`);
    page.$("#names-slot button").click();
    expect(page.assign).toHaveBeenCalledWith(`/company?team=${T}&to=${TO}&names=off`);
    await page.close();
    page = await bootCompany(asUser("owner"), json(ownerNoNames()), "&names=off");
    page.$("#names-slot button").click();
    expect(page.assign).toHaveBeenCalledWith(`/company?team=${T}`);
  });
});
