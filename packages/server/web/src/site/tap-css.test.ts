import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// happy-dom does no layout, so the rules that keep a page from scrolling sideways and a link tappable are read from the stylesheets.

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

/** The declarations of the first rule whose selector is exactly `selector`; null when there is none. */
const declarationsOf = (css: string, selector: string): string | null => {
  const escaped = selector.replace(/[.]/g, "\\.");
  return new RegExp(`^${escaped}\\s*\\{([^}]*)\\}`, "m").exec(css)?.[1] ?? null;
};

test("the button of the landing page's data card never grows past its card, so that its label wraps", () => {
  const rule = declarationsOf(read("landing.css"), ".data-card .btn");
  expect(rule).toContain("flex-shrink: 0");
  expect(rule).toContain("max-width: 100%");
});

test("an agreement link's tap area is 44px or more tall, and its own outline is replaced by the ring of its span", () => {
  const site = read("site.css");
  const padding = /padding:\s*(\d+)px 0/.exec(declarationsOf(site, ".agree a") ?? "")?.[1];
  expect(Number(padding) * 2 + 15).toBeGreaterThanOrEqual(44);
  expect(declarationsOf(site, ".agree a:focus-visible")).toContain("outline: none");
  expect(declarationsOf(site, ".agree a:focus-visible span")).toContain("outline: 2px solid var(--link)");
});
