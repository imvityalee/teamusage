import { Window } from "happy-dom";
import { afterAll, describe, expect, test } from "vitest";
import { fullView, nameless, TILES } from "./company.fixture.js";
import { tiles } from "./tiles.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

type View = Parameters<typeof tiles>[2];
const drawn = (view: View, lang: "en" | "ru" = "en") => {
  const list = tiles(doc, lang, view);
  return [...(list?.querySelectorAll("li.tile") ?? [])].map((li) => ({
    key: li.getAttribute("data-tile"),
    label: li.querySelector(".tile-label")?.textContent,
    value: li.querySelector(".tile-value")?.textContent,
    notes: [...li.querySelectorAll(".tile-note")].map((n) => n.textContent),
  }));
};
const keys = (view: View) => drawn(view).map((t) => t.key);
const tile = (view: View, key: string, lang: "en" | "ru" = "en") => drawn(view, lang).find((t) => t.key === key);

describe("from the full answer", () => {
  test("eight tiles, in the spec's order", () => {
    expect(keys(fullView())).toEqual(["coverage", "active", "median", "lines", "tokens", "engaged", "models", "seats"]);
  });

  test("coverage is a rounded percentage and can pass 100", () => {
    expect(tile(fullView(), "coverage")).toMatchObject({ label: "Coverage", value: "75%" });
    expect(tile({ ...fullView(), tiles: { ...TILES, coverage: 1.2 } }, "coverage")?.value).toBe("120%");
  });

  test("people active, with how many are connected", () => {
    expect(tile(fullView(), "active")).toMatchObject({ label: "People with an active day", value: "14", notes: ["18 connected"] });
  });

  test("the median score out of 100", () => {
    expect(tile(fullView(), "median")).toMatchObject({ label: "Median score", value: "61" });
  });

  test("lines are labelled 'Lines in applied edits', with the lines of existing files and the people with an engaged day", () => {
    const lines = tile(fullView(), "lines");
    expect(lines).toMatchObject({ label: "Lines in applied edits", value: "120,000" });
    expect(lines?.notes).toEqual(["30,000 in files that already existed", "9 of 12 had a day with an applied edit"]);
    expect(JSON.stringify(drawn(fullView()))).not.toMatch(/written|shipped|proficien/i);
  });

  test("tokens, with their split by agent", () => {
    expect(tile(fullView(), "tokens")).toMatchObject({ label: "Tokens in 28 days", value: "4.03B", notes: ["Claude Code 3.50B · Codex 531.3M"] });
  });

  test("in Russian the decimals are commas: the median, the tokens and the split by agent", () => {
    const view = { ...fullView(), tiles: { ...TILES, medianScore: 9.5, tokens: 4_040_000_000_000, tokensByAgent: [{ agent: "claude", tokens: 2_500_000 }] } } as View;
    expect(tile(view, "median", "ru")?.value).toBe("9,5");
    expect(tile(view, "tokens", "ru")).toMatchObject({ value: "4,04T", notes: ["Claude Code 2,5M"] });
    expect(tile(view, "median")?.value).toBe("9.5");
  });

  test("the engaged-day share, and the model mix with its three largest models and the number left", () => {
    expect(tile(fullView(), "engaged")).toMatchObject({ value: "62%" });
    expect(tile(fullView(), "models")?.notes).toEqual(["opus 50%", "sonnet 25%", "gpt 13%", "and 1 more"]);
  });

  test("the month's usage at API prices against the seat cost, marked an estimate", () => {
    const seats = tile(fullView(), "seats");
    expect(seats).toMatchObject({ label: "Usage at API prices", value: "$1,600.00" });
    expect(seats?.notes).toEqual(["Estimate", "Nov 2026: seats cost $450.00", "Some plans have no price"]);
  });
});

describe("from the answer of a member without names", () => {
  test("leaves out the tiles of work and of the engaged share, and the seats: no tile shows 0 for what is not known", () => {
    expect(keys(nameless())).toEqual(["coverage", "active", "median", "tokens", "models"]);
  });
});

describe("tiles the answer holds no figure of", () => {
  test("no coverage without headcounts, no median in a team of nobody, no lines while nobody has sent work counts", () => {
    const view = { ...fullView(), tiles: { ...TILES, coverage: null, medianScore: null, work: { ...TILES.work!, senders: 0 } } };
    expect(keys(view)).toEqual(["active", "tokens", "engaged", "models", "seats"]);
  });

  test("a window without tokens shows 0 tokens, and no agent split and no model mix", () => {
    const view = { ...fullView(), tiles: { ...TILES, tokens: 0, tokensByAgent: [], modelMix: [] } };
    expect(tile(view, "tokens")).toMatchObject({ value: "0", notes: [] });
    expect(keys(view)).not.toContain("models");
  });

  test("no seat tile when the answer holds no seats; seat prices not set say so", () => {
    expect(keys({ ...fullView(), seats: undefined })).not.toContain("seats");
    const unpriced = { ...fullView().seats!, plans: [{ ...fullView().seats!.plans[1]! }], unlabelled: null };
    expect(tile({ ...fullView(), seats: unpriced }, "seats")?.notes).toEqual(["Estimate", "No seat prices set for Nov 2026"]);
  });

  test("a view without tiles draws none", () => {
    expect(tiles(doc, "en", { scoreVersion: 1, to: "2026-12-04", scoreAccounts: "all" })).toBeNull();
  });
});

describe("in Russian", () => {
  test("every label and note reads in Russian", () => {
    expect(tile(fullView(), "coverage", "ru")?.label).toBe("Охват");
    expect(tile(fullView(), "lines", "ru")?.label).toBe("Строки в применённых правках");
    expect(tile(fullView(), "lines", "ru")?.notes).toEqual(["30\u00a0000 — в уже существовавших файлах", "У 9 из 12 был день с применённой правкой"]);
    expect(tile(fullView(), "seats", "ru")?.notes[0]).toBe("Оценка");
    expect(tile(fullView(), "seats", "ru")?.notes[1]).toBe("Стоимость подписок за нояб. 2026 г.: $450.00");
    expect(tile({ ...fullView(), seats: { ...fullView().seats!, plans: [], unlabelled: null } }, "seats", "ru")?.notes[1]).toBe("Цены подписок за нояб. 2026 г. не заданы");
  });
});

describe("worst-case numbers", () => {
  test("9,999,999,999 tokens read as 10.00B and a figure of 0 reads 0", () => {
    expect(tile({ ...fullView(), tiles: { ...TILES, tokens: 9_999_999_999 } }, "tokens")?.value).toBe("10.00B");
    expect(tile({ ...fullView(), tiles: { ...TILES, activePeople: 0 } }, "active")?.value).toBe("0");
  });

  test("a model with a long name and emoji is drawn whole, as text", () => {
    const model = `😀${"m".repeat(60)}<img src=x>`;
    const view = { ...fullView(), tiles: { ...TILES, modelMix: [{ agent: "claude", model, tokens: 1, share: 1 }] } };
    expect(tile(view, "models")?.notes[0]).toBe(`${model} 100%`);
    expect(doc.querySelector("img")).toBeNull();
  });
});
