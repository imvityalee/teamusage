import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// happy-dom does no layout, so the rule that keeps the landing page from scrolling sideways is read from the stylesheet.
const CSS = readFileSync(new URL("../../landing.css", import.meta.url), "utf8");

test("the button of the data card keeps its width in the row and never grows past its card, so that its label wraps", () => {
  const rule = /^\.data-card \.btn \{([^}]*)\}/m.exec(CSS)?.[1] ?? "";
  expect(rule).toContain("flex-shrink: 0");
  expect(rule).toContain("max-width: 100%");
});
