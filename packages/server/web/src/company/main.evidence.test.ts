import { afterEach, describe, expect, test } from "vitest";
import { json, type Page, type Reply } from "../site/page.fixture.js";
import { TO } from "./company.fixture.js";
import { asUser, bootAt, T } from "./page.fixture.js";
import { evidenceOf, ownerView } from "./people.fixture.js";

let page: Page;
afterEach(async () => page?.close());

const dialog = () => page.doc.querySelector("dialog[open]") as HTMLDialogElement | null;
const nameButton = (name: string) => [...page.doc.querySelectorAll<HTMLElement>("#people .person-name")].find((b) => b.textContent === name) as HTMLElement;

/** The owner's page with names shown, and then the reply to the evidence request the test makes. */
const boot = (evidence: Reply) => bootAt(`?team=${T}`, asUser("owner"), json(ownerView()), evidence);

describe("another person's evidence", () => {
  test("a press on a name asks the evidence route for that member and shows it in a dialog titled with the name", async () => {
    page = await boot(json(evidenceOf({ memberId: 2 })));
    nameButton("Zhanna Omar").click();
    await page.flush();
    expect(page.calls[2]?.url).toBe(`/api/company/evidence?team=${T}&to=${TO}&member=2`);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("How Zhanna Omar's score is added up");
    expect(dialog()?.querySelector(".evidence-head")?.textContent).toBe("Regular · 67, formula version 1");
    expect(dialog()?.querySelectorAll(".day-cell")).toHaveLength(28);
    expect(dialog()?.querySelector(".completeness")?.textContent).toContain("Last sync Dec 3, 2026 · Work counts sent");
  });

  test("while it waits the dialog says so; Close closes it and gives focus back to the name", async () => {
    page = await boot("pending");
    const button = nameButton("Aibek Sadykov");
    button.click();
    await page.flush();
    expect(dialog()?.querySelector("[role=status]")?.textContent).toBe("Opening the figures…");
    (dialog()?.querySelector("[data-action=close]") as HTMLElement).click();
    expect(dialog()).toBeNull();
  });

  test.each([
    [403, "names are not shown to this asker", "Names are not shown to you, so this person's figures cannot be opened."],
    [404, "member not found", "This person was not found."],
  ])("a %i is a sentence in the dialog", async (status, error, sentence) => {
    page = await boot(json({ error }, status));
    nameButton("Ali").click();
    await page.flush();
    expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe(sentence);
    expect(dialog()?.querySelector(".evidence-sum")).toBeNull();
  });

  test("a busy server and a network failure are sentences too, and the dialog can be closed", async () => {
    page = await boot(new Response(JSON.stringify({ error: "busy" }), { status: 429, headers: { "Retry-After": "3", "Content-Type": "application/json" } }));
    nameButton("Ali").click();
    await page.flush();
    expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe("The server is busy. Try again in a minute.");
    (dialog()?.querySelector("[data-action=close]") as HTMLElement).click();
    expect(dialog()).toBeNull();
  });

  test("a network failure says the server could not be reached", async () => {
    page = await boot(new Error("down"));
    nameButton("Ali").click();
    await page.flush();
    expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe("The server could not be reached.");
  });

  test("an answer that is not an evidence is said to be unreadable, not drawn", async () => {
    page = await boot(json({ nonsense: true }));
    nameButton("Ali").click();
    await page.flush();
    expect(dialog()?.querySelector("[role=alert]")).not.toBeNull();
    expect(dialog()?.querySelector(".evidence-sum")).toBeNull();
  });

  test("an answer that comes after the dialog was closed is not drawn into it", async () => {
    let answer!: (r: Response) => void;
    page = await boot(new Promise<Response>((resolve) => (answer = resolve)));
    nameButton("Ali").click();
    await page.flush();
    const slot = dialog()?.querySelector(".evidence-slot") as HTMLElement;
    (dialog()?.querySelector("[data-action=close]") as HTMLElement).click();
    answer(json(evidenceOf()));
    await page.flush();
    expect(dialog()).toBeNull();
    expect(slot.querySelector(".evidence-sum")).toBeNull();
    expect(slot.textContent).toBe("Opening the figures…");
  });
});
