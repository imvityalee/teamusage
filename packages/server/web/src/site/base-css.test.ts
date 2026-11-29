import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// happy-dom applies no overscroll behaviour, so what the stylesheet declares is read from the file itself.

const base = readFileSync(new URL("../../base.css", import.meta.url), "utf8");

/** The declarations of the first rule whose selector is exactly `selector`; null when there is none. */
const declarationsOf = (selector: string): string | null => new RegExp(`^${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "m").exec(base)?.[1] ?? null;

test("a scrolling table holds its sideways scroll to itself: it does not chain to the page or to the browser's back gesture", () => {
  expect(declarationsOf(".scroll")).toContain("overscroll-behavior-x: contain");
});
