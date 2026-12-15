import { describe, expect, test } from "vitest";
import { counted, tokensCell } from "./dom.js";
import { newDocument } from "./render.fixture.js";

/** U+00A0 NO-BREAK SPACE, which this runtime's Russian number format writes between thousands. */
const NBSP = " ";

const text = (lang: "en" | "ru", n: number) => counted(newDocument(), lang, "Members", n).map((c) => (typeof c === "string" ? c : c.textContent)).join("");

test("a heading's count reads like the footer beside it: thousands are separated in the language's way", () => {
  expect(text("en", 2000)).toBe("Members 2,000");
  expect(text("ru", 2000)).toBe(`Members 2${NBSP}000`);
});

test("below a thousand nothing changes", () => {
  expect([text("en", 0), text("en", 3), text("ru", 999)]).toEqual(["Members 0", "Members 3", "Members 999"]);
});

describe("tokensCell", () => {
  const cell = (n: number, cls?: string) => tokensCell(newDocument(), n, cls);

  test("below a million the text is the exact count and there is no hint", () => {
    const c = cell(999_999);
    expect(c.textContent).toBe("999,999");
    expect(c.hasAttribute("title")).toBe(false);
  });

  test("from a million up the text is short and the exact count is the hint", () => {
    const c = cell(44_200_000);
    expect(c.textContent).toBe("44.2M");
    expect(c.getAttribute("title")).toBe("44,200,000");
  });

  test("the class is set only when given", () => {
    expect(cell(5).hasAttribute("class")).toBe(false);
    expect(cell(5, "strong").getAttribute("class")).toBe("strong");
  });
});
