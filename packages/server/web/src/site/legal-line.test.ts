import { readFileSync } from "node:fs";
import { Window } from "happy-dom";
import { afterEach, expect, test } from "vitest";
import { legalLine } from "./legal-line.js";

const win = new Window();
const doc = win.document as unknown as Document;
afterEach(() => void doc.body.replaceChildren());

const LABELS = { terms: "Terms of service", privacy: "Privacy policy" };
const SENTENCE = "By creating a team you agree to the {terms} and confirm that you have read the {privacy}.";
/** The height in px of a link's text box on the line's 13px font, measured in a browser; happy-dom does no layout. */
const LINK_TEXT_HEIGHT = 15;
const links = (line: HTMLElement) => [...line.querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.textContent]);

test("the paragraph reads as the sentence, the markers replaced by the labels", () => {
  const line = legalLine(doc, SENTENCE, LABELS);
  expect(line.tagName).toBe("P");
  expect(line.textContent).toBe("By creating a team you agree to the Terms of service and confirm that you have read the Privacy policy.");
});

test("exactly two links, to /terms and /privacy, labelled as given", () => {
  expect(links(legalLine(doc, SENTENCE, LABELS))).toEqual([
    ["/terms", "Terms of service"],
    ["/privacy", "Privacy policy"],
  ]);
});

test("the links open in the same tab", () => {
  for (const a of legalLine(doc, SENTENCE, LABELS).querySelectorAll("a")) expect(a.hasAttribute("target")).toBe(false);
});

test("the markers may come in either order and a marker may stand alone", () => {
  expect(links(legalLine(doc, "{privacy} / {terms}", LABELS))).toEqual([
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of service"],
  ]);
});

test("a text without a marker draws no link and no 'undefined'", () => {
  const line = legalLine(doc, "Nothing to agree to.", LABELS);
  expect(line.querySelectorAll("a")).toHaveLength(0);
  expect(line.textContent).toBe("Nothing to agree to.");
});

test("a label holding markup is drawn as text", () => {
  const line = legalLine(doc, SENTENCE, { terms: "<b>Terms</b>", privacy: "P & P" });
  expect(line.querySelector("b")).toBeNull();
  expect(line.querySelector("a")?.textContent).toBe("<b>Terms</b>");
  expect(line.querySelectorAll("a")[1]?.textContent).toBe("P & P");
});

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("the line has a class of its own, which neither legal page uses", () => {
  const line = legalLine(doc, SENTENCE, LABELS);
  expect(line.className).toBe("small agree");
  for (const page of ["privacy.html", "terms.html"]) {
    const main = /<main class="([^"]*)"/.exec(read(page))?.[1] ?? "";
    expect(main.split(" ")).not.toContain("agree");
  }
});

test("its links are dim while pressed, and its long words break", () => {
  const css = read("site.css");
  expect(css).toMatch(/\.agree a:active[^{]*\{ opacity: \.6; \}/);
  expect(css).toMatch(/\.agree \{ overflow-wrap: anywhere; \}/);
});

test("a link's tap area is 44px or more tall, and its own outline is replaced by the ring of its span", () => {
  const css = read("site.css");
  const padding = Number(/^\.agree a \{ padding: (\d+)px 0; \}/m.exec(css)?.[1]);
  expect(LINK_TEXT_HEIGHT + 2 * padding).toBeGreaterThanOrEqual(44);
  expect(css).toMatch(/^\.agree a:focus-visible \{ outline: none; \}/m);
  expect(css).toMatch(/^\.agree a:focus-visible span \{ outline: 2px solid var\(--link\);/m);
});

test("each link holds its label in one span, which carries the focus ring so that the ring hugs the words", () => {
  for (const a of legalLine(doc, SENTENCE, LABELS).querySelectorAll("a")) {
    expect(a.children).toHaveLength(1);
    expect(a.children[0]?.tagName).toBe("SPAN");
    expect(a.children[0]?.textContent).toBe(a.textContent);
  }
});
