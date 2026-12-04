import { Window } from "happy-dom";
import { afterAll, afterEach, describe, expect, test, vi } from "vitest";
import type { CompanyView, PersonRow } from "@teamusage/shared";
import { ALI, AIBEK, ownerView, ZHANNA } from "./people.fixture.js";
import { peopleSection, type PeopleState } from "./people-table.js";
import { DEFAULT_SORT } from "./people-sort.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
afterEach(() => doc.querySelectorAll("dialog").forEach((d) => d.remove()));
const doc = win.document as unknown as Document;

const open = vi.fn();
const draw = (lang: "en" | "ru", view: CompanyView = ownerView(), state: PeopleState = { sort: DEFAULT_SORT }) => peopleSection(doc, lang, view, { open }, state) as HTMLElement;
const names = (section: HTMLElement) => [...section.querySelectorAll("tbody tr")].map((tr) => tr.querySelector(".person-name")?.textContent);
const cells = (tr: Element) => [...tr.children].map((c) => c.textContent);
const press = (section: HTMLElement, by: string) => (section.querySelector(`button[data-sort="${by}"]`) as HTMLElement).click();
const sortOf = (section: HTMLElement) => [...section.querySelectorAll("th[aria-sort]")].map((th) => `${th.querySelector("button")?.getAttribute("data-sort")} ${th.getAttribute("aria-sort")}`);

describe("what is drawn", () => {
  test("nothing when the answer holds no people, and nothing for an empty list", () => {
    const { people: _p, ...without } = ownerView();
    expect(peopleSection(doc, "en", without, { open }, { sort: DEFAULT_SORT })).toBeNull();
    expect(peopleSection(doc, "en", { ...ownerView(), people: [] }, { open }, { sort: DEFAULT_SORT })).toBeNull();
  });

  test("the columns, in the spec's order, each head a real button except the data column", () => {
    const section = draw("en");
    expect([...section.querySelectorAll("thead th")].map((th) => th.querySelector("button[data-sort]")?.getAttribute("data-sort") ?? "-")).toEqual(["name", "group", "score", "activeDays", "engagedDays", "fileEdits", "sessions", "lastActive", "-"]);
    expect([...section.querySelectorAll("thead button[data-sort]")].every((b) => b.getAttribute("type") === "button")).toBe(true);
    expect(section.querySelector("h2")?.textContent).toBe("People");
    expect(section.querySelector(".block-note")?.textContent).toBe("Sorted by name. Press a column heading to sort by it. Nobody is ranked.");
  });

  test("by name at first, from A, with the sorted head marked", () => {
    const section = draw("en");
    expect(names(section)).toEqual(["Aibek Sadykov", "Ali", "Zhanna Omar"]);
    expect(sortOf(section)).toEqual(["name ascending"]);
  });

  test("a row: the group, the plan beside stage and score, the days, the edits, the sessions, the last day and the completeness", () => {
    const row = draw("en").querySelector("tbody tr") as HTMLElement;
    expect(row.querySelector(".person-name")?.textContent).toBe("Aibek Sadykov");
    expect(cells(row).slice(1, 8)).toEqual(["Mobile", "Daily · 83Claude Team Premium", "20", "15", "300", "40", "Dec 3, 2026"]);
    expect(row.querySelector(".data-cell")?.textContent).toBe("Last sync Dec 3, 2026Work counts sentPlugin 0.5.0");
  });

  test("a person who joined lately has the New mark; one who sent no work counts shows dashes and says so; no group and no plan", () => {
    const row = [...draw("en").querySelectorAll("tbody tr")][1] as HTMLElement;
    expect(row.querySelector(".new-mark")?.textContent).toBe("New");
    expect(cells(row).slice(1, 8)).toEqual(["No group", "Not started · 5", "1", "—", "—", "—", "—"]);
    expect(row.querySelector(".data-cell")?.textContent).toBe("No sync yetNo work counts sent");
    expect(draw("en").querySelectorAll(".new-mark")).toHaveLength(1);
  });

  test("a rank is nowhere: no ordered list, no numbered column, no lines of code", () => {
    const section = draw("en");
    expect(section.querySelector("ol")).toBeNull();
    expect(section.textContent).not.toMatch(/rank(?!ed)|#|lines/i);
    expect([...section.querySelectorAll("tbody tr")].every((tr) => !/^\d+$/.test(tr.firstElementChild?.textContent ?? ""))).toBe(true);
  });

  test("in Russian: the heads, the stage and the plan name in Russian, the names as they are", () => {
    const section = draw("ru");
    expect([...section.querySelectorAll("thead th button[data-sort]")].map((b) => b.firstChild?.textContent)).toEqual(["Имя", "Группа", "Стадия · балл", "Активные дни", "Дни с правками", "Правки файлов", "Сессии", "Последний активный день"]);
    expect(cells(section.querySelector("tbody tr") as Element)[2]).toBe("Ежедневно · 83Claude Team Premium");
    expect(names(section)).toEqual(["Aibek Sadykov", "Ali", "Zhanna Omar"]);
  });
});

describe("sorting", () => {
  test("a column head sorts by it: the largest first, a second press turns it round, the head says which way", () => {
    const section = draw("en");
    press(section, "score");
    expect(names(section)).toEqual(["Aibek Sadykov", "Zhanna Omar", "Ali"]);
    expect(sortOf(section)).toEqual(["score descending"]);
    press(section, "score");
    expect(names(section)).toEqual(["Ali", "Zhanna Omar", "Aibek Sadykov"]);
    expect(sortOf(section)).toEqual(["score ascending"]);
    press(section, "name");
    expect(names(section)).toEqual(["Aibek Sadykov", "Ali", "Zhanna Omar"]);
  });

  test("a person with no value is last in both directions", () => {
    const section = draw("en");
    press(section, "engagedDays");
    expect(names(section)).toEqual(["Aibek Sadykov", "Zhanna Omar", "Ali"]);
    press(section, "engagedDays");
    expect(names(section)).toEqual(["Zhanna Omar", "Aibek Sadykov", "Ali"]);
  });

  test("the group sorts by its name, the last active day by date, equal values by name", () => {
    const section = draw("en");
    press(section, "group");
    expect(names(section)).toEqual(["Zhanna Omar", "Aibek Sadykov", "Ali"]);
    press(section, "lastActive");
    expect(names(section)).toEqual(["Aibek Sadykov", "Zhanna Omar", "Ali"]);
    const tied = { ...ownerView(), people: [{ ...ZHANNA, score: 50 }, { ...AIBEK, score: 50 }] };
    const other = draw("en", tied);
    press(other, "score");
    expect(names(other)).toEqual(["Aibek Sadykov", "Zhanna Omar"]);
  });

  test("the sort is kept in the state it was given, so a redraw in another language keeps it", () => {
    const state: PeopleState = { sort: DEFAULT_SORT };
    press(draw("en", ownerView(), state), "sessions");
    expect(state.sort).toEqual({ by: "sessions", dir: "desc" });
    expect(sortOf(draw("ru", ownerView(), state))).toEqual(["sessions descending"]);
  });

  test("names sort in the language's own order", () => {
    const people = ["Ёлкин", "Яна", "Андрей", "Борис"].map((name, i): PersonRow => ({ ...AIBEK, memberId: i + 10, name }));
    expect(names(draw("ru", { ...ownerView(), people }))).toEqual(["Андрей", "Борис", "Ёлкин", "Яна"]);
  });
});

describe("opening a person", () => {
  test("the name is a button and a press on it, or anywhere in its row, opens that person's evidence from the name button", () => {
    open.mockClear();
    const section = draw("en");
    const row = section.querySelector("tbody tr") as HTMLElement;
    const button = row.querySelector(".person-name") as HTMLElement;
    expect(button.tagName).toBe("BUTTON");
    button.click();
    (row.children[3] as HTMLElement).click();
    expect(open.mock.calls.map(([person, opener]) => [person.memberId, opener])).toEqual([[1, button], [1, button]]);
  });

  test("a press on a column head or on the sessions note does not open anyone", () => {
    open.mockClear();
    const section = draw("en");
    press(section, "score");
    (section.querySelector(".note-btn") as HTMLElement).click();
    expect(open).not.toHaveBeenCalled();
  });
});

describe("sessions", () => {
  test("the sessions head has a button that opens the note, word for word, in both languages", () => {
    for (const [lang, text] of [["en", "A session is one conversation with Claude Code. Clearing the context starts a new one, so one person's long chat and another's eight short ones can be the same work. The number is here to compare with Claude's own dashboard; it is not part of the score and is never used to compare people."], ["ru", "Сессия — один разговор с Claude Code. После очистки контекста начинается новая, поэтому один длинный разговор и восемь коротких могут быть одной и той же работой. Число показано, чтобы сверить его с дашбордом Claude; в балл оно не входит, и людей по нему не сравнивают."]] as const) {
      const section = draw(lang);
      const note = section.querySelector("th .note-btn") as HTMLElement;
      expect(note.getAttribute("aria-label")).toBe(lang === "en" ? "What is a session?" : "Что такое сессия?");
      note.click();
      const dialog = doc.querySelector("dialog[open]") as HTMLDialogElement;
      expect(dialog.querySelector("p")?.textContent).toBe(text);
      dialog.close();
    }
  });
});

describe("worst-case data", () => {
  const long = "N".repeat(60);
  test("a 60-character name, an unbreakable one, a single letter, non-Latin and emoji names and markup are text; the table keeps one row each", () => {
    const given = [long, "a.very.long.address@subdomain.example-company.com", "Я", "开发 🚀", "<img src=x onerror=alert(1)>"];
    const people = given.map((name, i): PersonRow => ({ ...AIBEK, memberId: 20 + i, name }));
    const section = draw("en", { ...ownerView(), people });
    expect(names(section).sort()).toEqual([...given].sort());
    expect(section.querySelector("img")).toBeNull();
  });

  test("500 people are 500 rows; every figure 0 is written out; a score of 0 and of 100; a person on no plan, on 13 plans", () => {
    const many = Array.from({ length: 500 }, (_, i): PersonRow => ({ ...AIBEK, memberId: 100 + i, name: `Person ${i}` }));
    expect(draw("en", { ...ownerView(), people: many }).querySelectorAll("tbody tr")).toHaveLength(500);
    const zero: PersonRow = { ...ALI, isNew: false, score: 0, activeDays: 0, engagedDays: 0, fileEdits: 0, sessions: 0, plans: [] };
    const plans = Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? "claude:team_premium" : "claude:max_5x"));
    const full: PersonRow = { ...AIBEK, memberId: 9, name: "Full", score: 100, plans };
    const section = draw("en", { ...ownerView(), people: [zero, full] });
    const rows = [...section.querySelectorAll("tbody tr")].map(cells);
    expect(rows[0]?.slice(2, 7)).toEqual(["Not started · 0", "0", "0", "0", "0"]);
    expect(rows[1]?.[2]).toMatch(/^Daily · 100/);
    expect(section.querySelector(".plan-names")?.getAttribute("title")).toBe(rows[1]?.[2]?.replace("Daily · 100", ""));
    expect(section.querySelector(".person-name")?.getAttribute("dir")).toBe("auto");
  });
});
