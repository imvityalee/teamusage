import type { Stats } from "@teamusage/shared";
import { describe, expect, test } from "vitest";
import { t } from "./i18n.js";
import { renderMember } from "./render.js";
import { newDocument, TODAY } from "./render.fixture.js";
import { memberStatsFixture } from "./test-fixtures.js";

/** The member page of member 1 with the given account keys, each worth 1,000 tokens. */
function page(keys: string[], lang: "en" | "ru"): HTMLElement {
  const stats = memberStatsFixture();
  const member = stats.members[0] as Stats["members"][number];
  member.byAccountPlan = keys.map((account) => ({ account, plan: "none", tokens: 1_000 }));
  member.byAccount = Object.fromEntries(keys.map((k) => [k, 1_000]));
  const doc = newDocument();
  const host = doc.createElement("div");
  host.append(renderMember(doc, stats, 1, lang, TODAY));
  return host;
}
const notes = (root: Element) => [...root.querySelectorAll(".accounts-note")].map((n) => n.textContent);

describe("member page: what the not-labelled and other-agents lines mean", () => {
  for (const lang of ["en", "ru"] as const) {
    test(`${lang}: each note appears only when its key is in the member's accounts`, () => {
      const unknown = t(lang, "acctUnknownNote");
      const other = t(lang, "acctOtherNote");
      expect(notes(page(["team:Devcats", "personal"], lang))).toEqual([]);
      expect(notes(page(["team:Devcats", "unknown"], lang))).toEqual([unknown]);
      expect(notes(page(["personal", "other"], lang))).toEqual([other]);
      expect(notes(page(["unknown", "other", "personal"], lang))).toEqual([unknown, other]);
    });
  }

  test("the notes follow the list, inside the same panel", () => {
    const root = page(["unknown"], "en");
    const list = root.querySelector("ul#accounts");
    const note = root.querySelector("p.note.accounts-note");
    expect(note?.parentElement).toBe(list?.parentElement);
    expect(list?.nextElementSibling).toBe(note);
  });
});
