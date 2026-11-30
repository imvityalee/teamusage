import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { PRIVACY, type LegalSection } from "./privacy.js";
import { TERMS } from "./terms.js";

const privacyHtml = readFileSync(new URL("../../privacy.html", import.meta.url), "utf8");
/** The text of every paragraph of a page's sections, in one language. */
const paragraphs = (sections: LegalSection[]): string => sections.flatMap((section) => section.paragraphs).join("\n");

test("the backup sentence says that both kinds of backup are kept for 30 days", () => {
  const en = "once a day as a snapshot of the whole disk; both kinds are kept for 30 days.";
  const ru = "и раз в сутки — снимком всего диска; и те и другие копии хранятся 30 дней.";
  expect(paragraphs(PRIVACY.en)).toContain(en);
  expect(paragraphs(PRIVACY.ru)).toContain(ru);
  expect(privacyHtml).toContain(en);
});

test("the Russian terms say that a person accepts an invitation to become an admin or a viewer", () => {
  expect(paragraphs(TERMS.ru)).toContain("принимаете приглашение стать администратором или наблюдателем");
});
