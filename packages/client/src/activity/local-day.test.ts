import { afterEach, beforeEach, expect, test } from "vitest";
import { edited, makeProjectsDir, owner, removeProjectsDir, said, SECRETS, writeLog } from "./activity.fixture.js";
import { readSessionLog } from "./session-reader.js";

// The day of an entry is the day on this machine's clock. The zone is set here, so the test says the same on any machine.

const S = "sess-ibis-0003";
const realZone = process.env.TZ;
let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => {
  removeProjectsDir(dir);
  if (realZone === undefined) delete process.env.TZ;
  else process.env.TZ = realZone;
});

async function daysIn(zone: string, timestamps: string[]): Promise<string[]> {
  process.env.TZ = zone;
  const entries = timestamps.flatMap((t, i) => [said(S, `m${i}`, t), edited(S, `e${i}`, t, ["+a"])]);
  const result = await readSessionLog(writeLog(dir, S, [owner(S, SECRETS.acme), ...entries]), S, { createdAt: async () => 1 });
  if (result.status !== "read") throw new Error(`the log was ${result.status}`);
  expect(result.reading.edits.map((e) => e.day)).toEqual(result.reading.messages.map((m) => m.day));
  expect(result.reading.days).toEqual([...new Set(result.reading.messages.map((m) => m.day))].sort());
  return result.reading.messages.map((m) => m.day);
}

test.each([
  ["Asia/Bishkek", ["2026-11-10", "2026-11-11", "2026-11-11"]], // UTC+6: the evening in UTC is the next day here
  ["UTC", ["2026-11-10", "2026-11-10", "2026-11-11"]],
  ["America/Los_Angeles", ["2026-11-10", "2026-11-10", "2026-11-10"]], // UTC-8: the small hours in UTC are the day before
])("in %s an entry counts on that zone's day", async (zone, days) =>
  expect(await daysIn(zone, ["2026-11-10T17:59:00.000Z", "2026-11-10T18:00:00.000Z", "2026-11-11T07:59:00.000Z"])).toEqual(days));

test("where the clocks change, the day follows the clock on both sides of the change", async () =>
  // Berlin: UTC+2 until 25 October 2026, 01:00 UTC, then UTC+1.
  expect(await daysIn("Europe/Berlin", ["2026-10-24T21:59:00.000Z", "2026-10-24T22:00:00.000Z", "2026-10-25T22:59:00.000Z", "2026-10-25T23:00:00.000Z"])).toEqual([
    "2026-10-24", "2026-10-25", "2026-10-25", "2026-10-26",
  ]));
