import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { LISTING_TIMEOUT_MS, litestreamListing, runFile, type RunFile } from "./litestream-listing.js";

/** `litestream ltx -level all -json` as Litestream 0.5.18 printed it in the hosted image (Task 4). */
const FIXTURE = readFileSync(new URL("./ltx-listing.json", import.meta.url), "utf8");

/** A command that answers `output` and records each call. */
function answering(output: string) {
  const calls: { file: string; args: string[]; timeoutMs: number }[] = [];
  const run: RunFile = async (file, args, timeoutMs) => {
    calls.push({ file, args, timeoutMs });
    return output;
  };
  return { run, calls };
}

test("the fixture's listing gives the time and the size of each file it names", async () => {
  const { run } = answering(FIXTURE);
  expect(await litestreamListing("/etc/litestream.yml", "/data/teamusage.sqlite", run)()).toEqual([
    { time: Date.parse("2026-11-29T17:46:02Z"), size: 8122 },
    { time: Date.parse("2026-11-29T17:46:02Z"), size: 8122 },
    { time: Date.parse("2026-11-29T17:46:03Z"), size: 8122 },
  ]);
});

test("an empty listing gives no file", async () => {
  expect(await litestreamListing("/c.yml", "/d.sqlite", answering("[]").run)()).toEqual([]);
});

test.each([
  ["output that is not JSON", "Error: no such bucket"],
  ["JSON that is not a list", '{"timestamp":"2026-11-29T17:46:02Z","size":1}'],
  ["an entry without a time", '[{"level":0,"size":1}]'],
  ["an entry whose time is not a date", '[{"timestamp":"yesterday","size":1}]'],
  ["an entry without a size", '[{"timestamp":"2026-11-29T17:46:02Z"}]'],
  ["an entry whose size is negative", '[{"timestamp":"2026-11-29T17:46:02Z","size":-1}]'],
  ["an entry whose size is a string", '[{"timestamp":"2026-11-29T17:46:02Z","size":"8122"}]'],
  ["an entry whose size is not finite", '[{"timestamp":"2026-11-29T17:46:02Z","size":1e999}]'],
])("%s rejects", async (_name, output) => {
  await expect(litestreamListing("/c.yml", "/d.sqlite", answering(output).run)()).rejects.toThrow();
});

test("the command is litestream with exactly these arguments, and a path holding a space or ; stays one argument", async () => {
  const { run, calls } = answering("[]");
  await litestreamListing("/etc/lite stream.yml", "/data/my db;rm -rf x.sqlite", run)();
  expect(calls).toEqual([
    {
      file: "litestream",
      args: ["ltx", "-config", "/etc/lite stream.yml", "-level", "all", "-json", "/data/my db;rm -rf x.sqlite"],
      timeoutMs: LISTING_TIMEOUT_MS,
    },
  ]);
  expect(LISTING_TIMEOUT_MS).toBe(30_000);
});

test("an entry of size 0 is a file", async () => {
  const output = '[{"timestamp":"2026-11-29T17:46:02Z","size":0}]';
  expect(await litestreamListing("/c.yml", "/d.sqlite", answering(output).run)()).toEqual([{ time: Date.parse("2026-11-29T17:46:02Z"), size: 0 }]);
});

test("a failing command rejects the listing", async () => {
  const run: RunFile = () => Promise.reject(new Error("exit 1"));
  await expect(litestreamListing("/c.yml", "/d.sqlite", run)()).rejects.toThrow();
});

// The real runner, with node itself as the command: it never starts Litestream.
const node = process.execPath;

test("the real runner passes each argument as it is, through no shell", async () => {
  const printArgs = "process.stdout.write(JSON.stringify(process.argv.slice(1)))";
  const args = ["my db;echo injected", "$HOME", "a|b", "`id`"];
  expect(JSON.parse(await runFile(node, ["-e", printArgs, ...args], 10_000))).toEqual(args);
});

test("the real runner rejects a non-zero exit", async () => {
  await expect(runFile(node, ["-e", "process.exit(3)"], 10_000)).rejects.toThrow();
});

// The one test that waits in real time (about 200 ms): only the real execFile timeout can show that the command is stopped.
test("the real runner stops a command that outlasts its time and rejects", async () => {
  await expect(runFile(node, ["-e", "setInterval(() => {}, 1000)"], 200)).rejects.toThrow();
});
