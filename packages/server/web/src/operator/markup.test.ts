import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

/** What the page's HTML and stylesheet must hold for a phone, a worst-case name and the Content-Security-Policy (read as text: no browser here). */

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const html = read("operator.html");
const css = read("operator.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("operator.html", () => {
  test("it has the metas of the other pages: viewport with viewport-fit, colour scheme, a theme colour for each scheme", () => {
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toMatch(/<meta name="theme-color" media="\(prefers-color-scheme: light\)"/);
    expect(html).toMatch(/<meta name="theme-color" media="\(prefers-color-scheme: dark\)"/);
  });

  test("it loads site.css, then operator.css, then one module script, and holds no inline script, style or event attribute", () => {
    expect(html.indexOf('href="./site.css"')).toBeGreaterThan(-1);
    expect(html.indexOf('href="./operator.css"')).toBeGreaterThan(html.indexOf('href="./site.css"'));
    expect(html).toContain('<script type="module" src="./src/operator/main.ts"></script>');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
    expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
  });

  test("it has a noscript sentence, one live region for a failed sign-out, and the views the script switches between", () => {
    expect(html).toContain('<noscript><p class="notice warn" data-i18n="noscript">');
    expect(html).toContain('id="signout-error" role="alert"');
    for (const view of ["loading", "failed", "signedOut", "notOperator", "list"]) expect(html).toContain(`data-view="${view}"`);
  });

  test("no heading carries a role of its own, which would take its heading role away", () => {
    expect(html).not.toMatch(/<h[1-6][^>]*\brole=/);
  });

  test("the sign-in link comes back to /operator, and no link goes to a team's page", () => {
    expect(html).toContain('href="/auth/github/start?to=operator"');
    expect(html).not.toMatch(/href="\/team\?|href="\/dashboard/);
  });
});

describe("operator.css", () => {
  const rule = (selector: string): string => {
    const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => (m[1] ?? "").split(",").map((s) => s.trim()).includes(selector));
    return (found?.[2] ?? "").replace(/\s+/g, " ");
  };

  test.each([".team-name", ".team-id", ".teams-table .owner"])("%s wraps a long value anywhere instead of widening the table", (selector) => {
    expect(rule(selector)).toContain("overflow-wrap: anywhere");
  });

  test("the last sync's day and its pill never wrap, and the pill sits under the day", () => {
    expect(rule(".sync-cell")).toContain("white-space: nowrap");
    expect(rule(".sync-cell")).not.toContain("overflow-wrap");
    expect(rule(".sync-cell .badge")).toContain("display: flex");
  });

  test("the team id is small monospace text", () => {
    expect(rule(".team-id")).toContain("ui-monospace");
  });

  test("numbers are right-aligned with figures of equal width", () => {
    expect(rule(".teams-table td.num")).toContain("text-align: right");
    expect(rule(".teams-table td.num")).toContain("font-variant-numeric: tabular-nums");
  });

  test("the table keeps its width inside the scroll box, which is why the page does not scroll sideways at 320 px", () => {
    expect(rule(".teams-table")).toMatch(/min-width: \d+px/);
  });

  test("it adds no motion, no transition and no animation", () => {
    expect(css).not.toMatch(/transition|animation|@keyframes/);
  });

  test("it sets no colour of its own: colours come from the tokens", () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
