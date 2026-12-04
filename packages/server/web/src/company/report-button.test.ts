import { Window } from "happy-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { reportButton } from "./report-button.js";
import { reportCsv } from "./report-csv.js";
import { ownerView } from "./people.fixture.js";

const win = new Window();
const doc = win.document as unknown as Document;
let blob: Blob | undefined;
let clicks: Element[] = [];

beforeEach(() => {
  blob = undefined;
  clicks = [];
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => ((blob = b as Blob), "blob:report-1"));
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  doc.addEventListener("click", (e) => {
    clicks.push(e.target as Element);
    e.preventDefault();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("a button that downloads the file the page writes from the answer it has: a CSV blob in a link, named by the date, taken out afterwards", async () => {
  const button = reportButton(doc, "en", "Acme", ownerView());
  expect(button.tagName).toBe("BUTTON");
  expect(button.textContent).toBe("Download the report");
  doc.body.append(button);
  button.click();
  const clicked = clicks.find((el) => el.tagName === "A");
  expect(clicked?.tagName).toBe("A");
  expect(clicked?.getAttribute("href")).toBe("blob:report-1");
  expect(clicked?.getAttribute("download")).toBe("teamusage-company-2026-12-04.csv");
  expect(blob?.type).toBe("text/csv;charset=utf-8");
  const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)).toBe(reportCsv("en", "Acme", ownerView()));
  expect(doc.querySelector("a[download]")).toBeNull();
  vi.runAllTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:report-1");
  button.remove();
});

test("the button's text follows the language", () => {
  expect(reportButton(doc, "ru", "Acme", ownerView()).textContent).toBe("Скачать отчёт");
});

test("the Content-Security-Policy has no directive that stops a download from a blob: link (default-src does not cover navigation or downloads; navigate-to and sandbox would)", async () => {
  const { readFileSync } = await import("node:fs");
  const main = readFileSync(new URL("../../../src/main.ts", import.meta.url), "utf8");
  const policy = /const CSP =\s*([\s\S]*?);\n/.exec(main)?.[1] ?? "";
  expect(policy).toContain("default-src 'self'");
  expect(policy).not.toMatch(/navigate-to|sandbox/);
});
