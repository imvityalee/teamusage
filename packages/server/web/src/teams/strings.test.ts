import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { expectComplete, expectEnglishInHtml } from "../site/i18n.fixture.js";
import { strings } from "./strings.js";

const html = readFileSync(new URL("../../teams.html", import.meta.url), "utf8");

test("both tables have the same keys, no empty text and the same placeholders", () => {
  expectComplete(strings);
});

test("the page's HTML already reads in English", () => {
  expectEnglishInHtml(html, strings);
});

test("the page names every key it fills, and nothing outside the table", () => {
  const used = [...html.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g)].map((m) => m[1]);
  expect(used.filter((k) => !Object.hasOwn(strings.en, k as string))).toEqual([]);
});

test("the page has no inline script, style attribute or event attribute", () => {
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
  expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
});

test("the list's link reads 'Create a team' in the HTML until the page draws it, and that is the key's English", () => {
  expect(/id="create-link"[^>]*>([^<]*)</.exec(html)?.[1]).toBe(strings.en.createTeamLink);
});

test("the waiting screen and the request mail say what the owner approved", () => {
  const { en, ru } = strings;
  expect(en.waitingText).toBe(
    "Tell us who you are and which team you want to add, and we will answer by email. If someone wants you in their team, ask its owner for an invitation link and open it.",
  );
  expect(ru.waitingText).toBe(
    "Напишите нам, кто вы и какую команду хотите добавить, — мы ответим по почте. Если вас зовут в команду, попросите у её владельца ссылку-приглашение и откройте её.",
  );
  expect(en.waitingTextNoContact).toBe("If someone wants you in their team, ask its owner for an invitation link and open it.");
  expect(ru.waitingTextNoContact).toBe("Если вас зовут в команду, попросите у её владельца ссылку-приглашение и откройте её.");
  expect(ru.waitingTitle).toBe("Пока идёт бета, новые команды создаются только с нашего одобрения");
  expect(en.mailSubject).toBe("Request to add a team on teamusage: {login}");
  expect(ru.mailSubject).toBe("Заявка на новую команду в teamusage: {login}");
  expect(en.mailBody).toContain("(GitHub user ID {id})");
});
