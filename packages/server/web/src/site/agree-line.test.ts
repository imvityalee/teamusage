import { Window } from "happy-dom";
import { afterAll, expect, test } from "vitest";
import { expectComplete } from "./i18n.fixture.js";
import { agreeLabels, agreeLine } from "./agree-line.js";

const win = new Window();
afterAll(() => void win.happyDOM.close());
const doc = win.document as unknown as Document;

test("the labels exist in both languages, with the Russian ones in the accusative", () => {
  expectComplete(agreeLabels);
  expect(agreeLabels.ru.terms).toBe("Условия использования");
  expect(agreeLabels.ru.privacy).toBe("Политику конфиденциальности");
});

test.each(["en", "ru"] as const)("the %s line is the page's sentence with this language's two labels as links", (lang) => {
  const line = agreeLine(doc, lang, "{terms} / {privacy}");
  expect([...line.querySelectorAll("a")].map((a) => a.textContent)).toEqual([agreeLabels[lang].terms, agreeLabels[lang].privacy]);
});
