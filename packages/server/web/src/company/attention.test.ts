import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import type { CompanyView } from "@teamusage/shared";
import { attentionSection } from "./attention.js";
import { ownerNoNames, ownerView } from "./people.fixture.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

const lists = (section: HTMLElement) => [...section.querySelectorAll(".attention-group")].map((g) => [g.querySelector("h3")?.textContent, [...g.querySelectorAll("li")].map((li) => li.textContent)]);

describe("the two lists", () => {
  test("by name, with the last active day and the last sync, so that 'does not use' is told from 'does not send'", () => {
    const section = attentionSection(doc, "en", ownerView()) as HTMLElement;
    expect(section.querySelector("h2")?.textContent).toBe("Needs attention");
    expect(lists(section)).toEqual([
      ["Not seen for more than 7 days", ["Zhanna OmarLast active Dec 1, 2026 · Last sync Dec 2, 2026"]],
      ["Not seen for more than 30 days", ["AliNo usage in the last six months · No sync yet"]],
    ]);
    expect(section.querySelector(".block-note")?.textContent).toBe("A person who has not synced may still be working, so look at the last sync before asking.");
  });

  test("an empty list says so", () => {
    const view: CompanyView = { ...ownerView(), attention: { notSeen7: [], notSeen30: [] } };
    expect(lists(attentionSection(doc, "en", view) as HTMLElement).map(([, l]) => l)).toEqual([["No one."], ["No one."]]);
  });

  test("a person the answer has no row for is named by number, never left out", () => {
    const view: CompanyView = { ...ownerView(), attention: { notSeen7: [{ memberId: 77, lastActiveDay: null, lastSyncAt: null }], notSeen30: [] } };
    expect(lists(attentionSection(doc, "en", view) as HTMLElement)[0]?.[1]).toEqual(["Member 77No usage in the last six months · No sync yet"]);
  });

  test("in Russian", () => {
    const section = attentionSection(doc, "ru", ownerView()) as HTMLElement;
    expect(lists(section)[0]).toEqual(["Не появлялись больше 7 дней", ["Zhanna OmarПоследний активный день: 1 дек. 2026 г. · Последняя отправка: 2 дек. 2026 г."]]);
  });
});

describe("the two counts", () => {
  test("a view without names holds only the counts, with no name and no list", () => {
    const section = attentionSection(doc, "en", ownerNoNames()) as HTMLElement;
    expect([...section.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["1 person not seen for more than 7 days", "1 person not seen for more than 30 days"]);
    expect(section.querySelector(".attention-group")).toBeNull();
    expect(section.textContent).not.toMatch(/Zhanna|Ali\b/);
  });

  test.each([[1, "1 участник не появлялся больше 7 дней"], [2, "2 участника не появлялись больше 7 дней"], [5, "5 участников не появлялись больше 7 дней"], [11, "11 участников не появлялись больше 7 дней"], [21, "21 участник не появлялся больше 7 дней"], [0, "0 участников не появлялись больше 7 дней"]])("Russian plural of %i", (n, text) => {
    const view: CompanyView = { ...ownerNoNames(), attentionCounts: { notSeen7: n, notSeen30: 0 } };
    expect(attentionSection(doc, "ru", view)?.querySelector("li")?.textContent).toBe(text);
  });

  test("an answer with neither draws nothing", () => {
    const { attentionCounts: _a, ...view } = ownerNoNames();
    expect(attentionSection(doc, "en", view)).toBeNull();
  });
});
