import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { expectComplete, expectEnglishInHtml } from "../site/i18n.fixture.js";
import { strings } from "./strings.js";

const landingHtml = readFileSync(new URL("../../landing.html", import.meta.url), "utf8");

test("both tables have the same keys, no empty text and the same placeholders", () => {
  expectComplete(strings);
});

test("the page's HTML already reads in English", () => {
  expectEnglishInHtml(landingHtml, strings);
});

test("the page names every key it fills, and nothing outside the table", () => {
  const used = [...landingHtml.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g)].map((m) => m[1]);
  expect(used.filter((k) => !Object.hasOwn(strings.en, k as string))).toEqual([]);
});

test("the table holds no key the page does not use (the title key names the <title>)", () => {
  const used = new Set(["title", ...[...landingHtml.matchAll(/data-i18n(?:-label|-placeholder)?="([^"]+)"/g)].map((m) => m[1])]);
  expect(Object.keys(strings.en).filter((k) => !used.has(k))).toEqual([]);
});

test("the <title> of the HTML is the English title", () => {
  expect(/<title>([^<]*)<\/title>/.exec(landingHtml)?.[1]).toBe(strings.en.title);
});

test("the start block says new teams are added by approval, above the note about the price", () => {
  const block = /<section class="block start">([\s\S]*?)<\/section>/.exec(landingHtml)?.[1] ?? "";
  expect([...block.matchAll(/class="note" data-i18n="(\w+)"/g)].map((m) => m[1])).toEqual(["startApproval", "startNote"]);
  expect(strings.en.startApproval).toBe("New teams are added by approval during the beta.");
  expect(strings.ru.startApproval).toBe("Пока идёт бета, новые команды создаются только с нашего одобрения.");
});
