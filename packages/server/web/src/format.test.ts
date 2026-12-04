import { describe, expect, test } from "vitest";
import { compact, count, daysSince, decimal, full, initials, rangeText, shortDate, usd } from "./format.js";
import { agentName } from "./agents.js";

describe("count", () => {
  test("a whole number in the page's language: a comma between thousands in English, a no-break space in Russian", () => {
    expect([count("en", 100_000), count("ru", 100_000)]).toEqual(["100,000", "100\u00a0000"]);
    expect([count("en", 1234.6), count("ru", 0), count("ru", 1234)]).toEqual(["1,235", "0", "1\u00a0234"]);
  });
});

describe("decimal", () => {
  test("a number with decimals in the page's language: a point in English, a comma in Russian", () => {
    expect([decimal("en", 9.5, 1), decimal("ru", 9.5, 1)]).toEqual(["9.5", "9,5"]);
    expect([decimal("en", 6.25, 3), decimal("ru", 6.25, 3)]).toEqual(["6.250", "6,250"]);
    expect(decimal("ru", 1234.5, 1)).toBe("1\u00a0234,5");
  });

  test("a minimum below the maximum drops decimals a whole number does not need", () => {
    expect([decimal("ru", 70, 1, 0), decimal("ru", 9.5, 1, 0), decimal("en", 70, 1, 0)]).toEqual(["70", "9,5", "70"]);
  });
});

describe("full", () => {
  test("groups thousands", () => {
    expect(full(2936526460)).toBe("2,936,526,460");
    expect(full(0)).toBe("0");
    expect(full(1234.6)).toBe("1,235");
  });
});

describe("compact with a language", () => {
  test("Russian writes the decimal comma and groups with a no-break space; without a language nothing changes", () => {
    expect([compact(2_500_000, "ru"), compact(4_040_000_000_000, "ru"), compact(2_936_526_460, "ru")]).toEqual(["2,5M", "4,04T", "2,94B"]);
    expect([compact(2_500_000, "en"), compact(2_500_000)]).toEqual(["2.5M", "2.5M"]);
    expect([compact(44_000, "ru"), compact(44_000, "en"), compact(950, "ru")]).toEqual(["44\u00a0000", "44,000", "950"]);
  });
});

describe("compact", () => {
  test("uses B, M or the full number", () => {
    expect(compact(2936526460)).toBe("2.94B");
    expect(compact(44200000)).toBe("44.2M");
    expect(compact(950)).toBe("950");
    expect(compact(44000)).toBe("44,000");
    expect(compact(0)).toBe("0");
  });

  test("moves up a unit when rounding reaches 1000", () => {
    expect(compact(999_960_000)).toBe("1.00B");
    expect(compact(999_999_999_999)).toBe("1.00T");
  });

  test("uses T from a trillion, on both sides of each step", () => {
    expect(compact(999_940_000)).toBe("999.9M");
    expect(compact(1_000_000_000)).toBe("1.00B");
    expect(compact(999_994_999_999)).toBe("999.99B");
    expect(compact(1_000_000_000_000)).toBe("1.00T");
    expect(compact(4_031_300_000_000)).toBe("4.03T");
  });

  test("keeps the sign of a negative number", () => {
    expect(compact(-44_200_000)).toBe("-44.2M");
    expect(compact(-2_936_526_460)).toBe("-2.94B");
    expect(compact(-4_031_300_000_000)).toBe("-4.03T");
  });

  test("uses Q from a quadrillion, on both sides of the step", () => {
    expect(compact(999_994_999_999_999)).toBe("999.99T");
    expect(compact(999_995_000_000_000)).toBe("1.00Q");
    expect(compact(1e15)).toBe("1.00Q");
    expect(compact(-999_995_000_000_000)).toBe("-1.00Q");
  });

  test("rounds an exact half away from zero, on both sides of zero", () => {
    expect(compact(1_005_000_000)).toBe("1.01B");
    expect(compact(-1_005_000_000)).toBe("-1.01B");
    expect(compact(44_250_000)).toBe("44.3M");
    expect(compact(-44_250_000)).toBe("-44.3M");
  });

  test("reads the largest exact integer as Q", () => {
    expect(compact(Number.MAX_SAFE_INTEGER)).toBe("9.01Q");
  });
});

describe("usd", () => {
  test("shows dollars with two decimals", () => {
    expect(usd(2023.09)).toBe("$2,023.09");
    expect(usd(0)).toBe("$0.00");
    expect(usd(0.005)).toBe("$0.01");
  });
});

describe("dates", () => {

  test("daysSince counts local calendar days, never below zero", () => {
    const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString();
    expect(daysSince(at(2026, 11, 18, 1), "2026-11-18")).toBe(0);
    expect(daysSince(at(2026, 11, 17, 23), "2026-11-18")).toBe(1);
    expect(daysSince(at(2026, 11, 8, 12), "2026-11-18")).toBe(10);
    expect(daysSince(at(2026, 11, 19, 12), "2026-11-18")).toBe(0);
    expect(daysSince("not a date", "2026-11-18")).toBeNull();
  });

  test("shortDate formats a calendar date in the given locale", () => {
    expect(shortDate("2026-11-18", "en-US")).toBe("Nov 18");
    expect(shortDate("2026-11-18", "ru-RU")).toMatch(/^18 нояб/);
  });
});

describe("agentName", () => {
  test("names known agents and keeps unknown ids", () => {
    expect(agentName("claude")).toBe("Claude Code");
    expect(agentName("codex")).toBe("Codex");
    expect(agentName("gemini")).toBe("Gemini CLI");
    expect(agentName("opencode")).toBe("OpenCode");
    expect(agentName("copilot")).toBe("Copilot");
    expect(agentName("aider")).toBe("aider");
    expect(agentName("__proto__")).toBe("__proto__");
    expect(agentName("toString")).toBe("toString");
  });
});

describe("initials", () => {
  test("first letters of the first two words, Latin or Cyrillic", () => {
    expect(initials("Alice Archer")).toBe("AA");
    expect(initials("bao nguyen van")).toBe("BN");
    expect(initials("Айгерим Садыкова")).toBe("АС");
    expect(initials("  Cher  ")).toBe("C");
    expect(initials("Élodie d'Arc")).toBe("ÉD");
  });

  test("a name with markup gives letters only; a name without letters gives ?", () => {
    expect(initials(`<img src=x onerror="alert(1)">`)).toBe("IS");
    expect(initials("123 456")).toBe("?");
    expect(initials("")).toBe("?");
    expect(initials("<>")).toBe("?");
  });

  test("always one or two characters", () => {
    for (const name of ["ß ß", "ﬁ x", "𝒜lpha 𝔅eta", "a".repeat(500)]) expect([...initials(name)].length).toBeLessThanOrEqual(2);
  });
});

describe("rangeText", () => {
  test("same year: day and month for both ends, the year once at the end", () => {
    expect(rangeText("2026-08-21", "2026-11-18", "en-GB")).toBe("21 Aug – 18 Nov 2026");
  });
  test("month names do not depend on the run date", () => {
    expect(rangeText("2026-05-02", "2026-09-30", "en-GB")).toBe("2 May – 30 Sept 2026");
    expect(rangeText("2026-09-01", "2026-12-20", "en-GB")).toBe("1 Sept – 20 Dec 2026");
  });
  test("different years: both ends carry their year", () => {
    expect(rangeText("2025-11-18", "2026-02-03", "en-GB")).toBe("18 Nov 2025 – 3 Feb 2026");
  });
  test("Russian uses Russian month abbreviations", () => {
    expect(rangeText("2026-08-21", "2026-11-18", "ru-RU")).toBe("21 авг. – 18 нояб. 2026 г.");
    expect(rangeText("2025-11-18", "2026-02-03", "ru-RU")).toBe("18 нояб. 2025 г. – 3 февр. 2026 г.");
  });
});
