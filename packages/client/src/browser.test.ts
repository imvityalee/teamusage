import { expect, test, vi } from "vitest";
import { BROWSER_NOT_OPENED, BrowserError, openerFor, openInBrowser } from "./browser.js";
import type { runProgram } from "./run.js";

const URL_TEXT = "https://usage.example.com/team/open#x";
const exits = (code: number) => vi.fn<typeof runProgram>(async () => ({ code, stdout: "", stderr: "" }));

test("the message is the fixed text", () => {
  expect(BROWSER_NOT_OPENED).toBe("could not open a browser on this machine; run `teamusage dashboard --print` in a terminal and open the link it prints");
});

test.each([
  ["darwin", { file: "open", args: [URL_TEXT] }],
  ["win32", { file: "rundll32", args: ["url.dll,FileProtocolHandler", URL_TEXT] }],
  ["linux", { file: "xdg-open", args: [URL_TEXT] }],
  ["freebsd", { file: "xdg-open", args: [URL_TEXT] }],
] as const)("on %s the opener is a program with an argument array", (platform, opener) => {
  expect(openerFor(platform, URL_TEXT)).toEqual(opener);
});

test("openInBrowser starts the platform's opener with the address and resolves when it exits 0", async () => {
  const run = exits(0);
  await openInBrowser(URL_TEXT, "darwin", run);
  expect(run).toHaveBeenCalledExactlyOnceWith("open", [URL_TEXT]);
});

test("an address with &, a space or a quote is passed as one argument, unchanged", async () => {
  const awkward = `https://usage.example.com/a&b c'd"e/open#x`;
  const run = exits(0);
  await openInBrowser(awkward, "linux", run);
  expect(run).toHaveBeenCalledExactlyOnceWith("xdg-open", [awkward]);
  expect(openerFor("win32", awkward).args).toEqual(["url.dll,FileProtocolHandler", awkward]);
});

test("an opener that exits with an error is a BrowserError with the fixed message", async () => {
  const failure = await openInBrowser(URL_TEXT, "linux", exits(1)).catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(BrowserError);
  expect((failure as Error).message).toBe(BROWSER_NOT_OPENED);
});

test("an opener that cannot start is a BrowserError with the fixed message, not the start error", async () => {
  const run = vi.fn<typeof runProgram>(async () => {
    throw Object.assign(new Error(`spawn xdg-open ENOENT ${URL_TEXT}`), { code: "ENOENT" });
  });
  const failure = await openInBrowser(URL_TEXT, "linux", run).catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(BrowserError);
  expect((failure as Error).message).toBe(BROWSER_NOT_OPENED);
});
