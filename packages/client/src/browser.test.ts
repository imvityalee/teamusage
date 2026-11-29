import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BROWSER_NOT_OPENED, BrowserError, OPENER_WINDOW_MS, openerFor, openInBrowser, type StartProgram } from "./browser.js";

const URL_TEXT = "https://usage.example.com/team/open#x";

const childProcess = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => childProcess);

/** An opener the test drives: it exits, fails to start or keeps running only when the test says so. */
const program = () => Object.assign(new EventEmitter(), { unref: vi.fn() });
type Program = ReturnType<typeof program>;
const starting = (child: Program) => vi.fn<StartProgram>(() => child);

/** Whether `promise` has settled after the timers have run for `ms`. */
async function settledAfter(promise: Promise<unknown>, ms: number): Promise<boolean> {
  let settled = false;
  promise.then(
    () => (settled = true),
    () => (settled = true),
  );
  await vi.advanceTimersByTimeAsync(ms);
  return settled;
}

const expectNotOpened = async (opening: Promise<void>) => {
  const failure = await opening.catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(BrowserError);
  expect((failure as Error).message).toBe(BROWSER_NOT_OPENED);
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

test("the message is the fixed text, and an opener counts as having opened after 3 seconds", () => {
  expect(BROWSER_NOT_OPENED).toBe(
    "could not open a browser on this machine; run `teamusage dashboard --print` in a terminal and open the link it prints",
  );
  expect(OPENER_WINDOW_MS).toBe(3_000);
});

test.each([
  ["darwin", { file: "open", args: [URL_TEXT] }],
  ["win32", { file: "rundll32", args: ["url.dll,FileProtocolHandler", URL_TEXT] }],
  ["linux", { file: "xdg-open", args: [URL_TEXT] }],
  ["freebsd", { file: "xdg-open", args: [URL_TEXT] }],
] as const)("on %s the opener is a program with an argument array", (platform, opener) => {
  expect(openerFor(platform, URL_TEXT)).toEqual(opener);
});

test("the platform's opener starts with the address, lets the program go on, and an exit 0 is opened at once", async () => {
  const child = program();
  const start = starting(child);
  const opening = openInBrowser(URL_TEXT, "darwin", start);
  expect(start).toHaveBeenCalledExactlyOnceWith("open", [URL_TEXT]);
  expect(child.unref).toHaveBeenCalledOnce();
  child.emit("exit", 0);
  expect(await settledAfter(opening, 0)).toBe(true);
  await opening;
});

test("an address with &, a space or a quote is passed as one argument, unchanged", async () => {
  const awkward = `https://usage.example.com/a&b c'd"e/open#x`;
  const child = program();
  const start = starting(child);
  const opening = openInBrowser(awkward, "linux", start);
  child.emit("exit", 0);
  await opening;
  expect(start).toHaveBeenCalledExactlyOnceWith("xdg-open", [awkward]);
  expect(openerFor("win32", awkward).args).toEqual(["url.dll,FileProtocolHandler", awkward]);
});

test("an opener that never exits, as xdg-open running the browser itself, has opened the address once the window has passed", async () => {
  const opening = openInBrowser(URL_TEXT, "linux", starting(program()));
  expect(await settledAfter(opening, OPENER_WINDOW_MS - 1)).toBe(false);
  expect(await settledAfter(opening, 1)).toBe(true);
  await opening;
});

test("an opener that exits with an error at once is not opened", async () => {
  const child = program();
  const opening = openInBrowser(URL_TEXT, "linux", starting(child));
  child.emit("exit", 1);
  await expectNotOpened(opening);
});

test("an opener that exits with an error just inside the window is not opened", async () => {
  const child = program();
  const opening = openInBrowser(URL_TEXT, "linux", starting(child));
  await vi.advanceTimersByTimeAsync(OPENER_WINDOW_MS - 1);
  child.emit("exit", 3);
  await expectNotOpened(opening);
});

test("an opener that cannot start is not opened, and the start error with the address is not the message", async () => {
  const child = program();
  const opening = openInBrowser(URL_TEXT, "linux", starting(child));
  child.emit("error", Object.assign(new Error(`spawn xdg-open ENOENT ${URL_TEXT}`), { code: "ENOENT" }));
  await expectNotOpened(opening);
});

test("an opener whose start throws is not opened", async () => {
  const start = vi.fn<StartProgram>(() => {
    throw new Error(`spawn EINVAL ${URL_TEXT}`);
  });
  await expectNotOpened(openInBrowser(URL_TEXT, "win32", start));
});

test("with no runner passed, the opener is spawned with the address as one argument and no shell", async () => {
  const child = program();
  childProcess.spawn.mockReturnValueOnce(child);
  const opening = openInBrowser(URL_TEXT, "darwin");
  child.emit("exit", 0);
  await opening;
  expect(childProcess.spawn).toHaveBeenCalledExactlyOnceWith("open", [URL_TEXT], { stdio: "ignore", windowsHide: true });
});
