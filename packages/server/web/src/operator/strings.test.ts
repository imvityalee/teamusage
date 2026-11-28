import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { expectComplete, expectEnglishInHtml } from "../site/i18n.fixture.js";
import { strings } from "./strings.js";

const html = readFileSync(new URL("../../operator.html", import.meta.url), "utf8");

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

test("the English texts of the brief are the ones in the table", () => {
  expect(strings.en).toMatchObject({
    title: "Operator · teamusage",
    heading: "Teams",
    countLine: "{count} of {max}",
    signedOutTitle: "Sign in to open the operator page",
    signInGithub: "Sign in with GitHub",
    notOperatorTitle: "This page is for the operator of this service.",
    notOperatorText: "You are signed in as @{login}.",
    yourTeams: "Your teams",
    empty: "No team has been created yet.",
    noMatch: "No team matches “{query}”.",
    searchLabel: "Search teams",
    searchPlaceholder: "Team or owner",
    never: "Never",
    notSyncing: "Not syncing",
    failedText: "The server could not be reached.",
    refusedText: "The server refused the request ({status}).",
    tryAgain: "Try again",
    loading: "Loading…",
    signOut: "Sign out",
    signOutFailed: "Could not sign out. Try again.",
  });
});

test("Russian speaks to the reader as «вы» and uses the glossary: участник, устройство, отправка, команда", () => {
  const ru = Object.values(strings.ru).join("\n");
  expect(ru).not.toMatch(/\bты\b|\bтвой|\bтебя\b|\bтебе\b/i);
  expect(strings.ru.colMembers).toBe("Участники");
  expect(strings.ru.colMachines).toBe("Устройства");
  expect(strings.ru.colLastSync).toContain("отправка");
  expect(strings.ru.colTeam).toBe("Команда");
});
