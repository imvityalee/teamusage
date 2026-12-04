import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { expectComplete, expectEnglishInHtml } from "../site/i18n.fixture.js";
import { parts, strings } from "./strings.js";

const html = readFileSync(new URL("../../company.html", import.meta.url), "utf8");

test("both tables have the same keys, no empty text and the same placeholders", () => {
  expectComplete(strings);
});

test("no two parts share a key", () => {
  const keys = Object.values(parts).flatMap((part) => Object.keys(part.en));
  expect(keys.length).toBe(new Set(keys).size);
});

test("the page's HTML already reads in English, and names only keys of the table", () => {
  expectEnglishInHtml(html, strings);
  const used = [...html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].map((m) => m[1] as string);
  expect(used.filter((k) => !Object.hasOwn(strings.en, k))).toEqual([]);
});

test("the page has no inline script, style attribute or event attribute, and loads its own script and styles", () => {
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
  expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
  expect(html).toMatch(/src="\.\/src\/company\/main\.ts"/);
  expect(html).toMatch(/href="\.\/company\.css"/);
});

test("the stage names are the owner's words in both languages", () => {
  expect([strings.en.stage_daily, strings.en.stage_regular, strings.en.stage_occasional, strings.en.stage_not_started, strings.en.stage_not_connected]).toEqual(["Daily", "Regular", "Occasional", "Not started", "Not connected"]);
  expect([strings.ru.stage_daily, strings.ru.stage_regular, strings.ru.stage_occasional, strings.ru.stage_not_started, strings.ru.stage_not_connected]).toEqual(["Ежедневно", "Регулярно", "Изредка", "Не начато", "Нет подключения"]);
  expect(strings.ru.ownTitle).toBe("Ваш балл использования");
  expect(strings.ru.colGroup).toBe("Группа");
});

test("the word 'proficiency' is nowhere, and the purpose statement is the spec's, word for word", () => {
  expect(JSON.stringify(strings)).not.toMatch(/proficien|профициент|квалификац/i);
  expect(strings.en.purpose).toBe("These figures show how the team uses coding agents. They are not used to evaluate anyone's work.");
});
