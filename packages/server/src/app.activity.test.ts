import { addDays, MAX_ACTIVITY_BATCH, MAX_DAY_ACCOUNTS, MAX_DAY_LINES } from "@teamusage/shared";
import { describe, expect, test } from "vitest";
import { storedActivity } from "./activity-store.js";
import { work as workOf } from "./activity.fixture.js";
import { MID, record } from "./app.fixture.js";
import * as selfHosted from "./app.harness.js";
import { countOf } from "./db.js";
import { testCaps, testLimits } from "./hosted.fixture.js";
import { requestAs, twoTeams, type World } from "./hosted.two-teams.fixture.js";

// POST /api/usage with work counts. Team B's machine sends; both teams' machines have the same id, so a row written
// by the machine id alone would show in team A.

const NOW = Date.parse("2026-11-26T10:30:00.000Z");
const DAY = "2026-11-25";
/** A work count of `DAY`; `over` may hold what a client must not send. */
const work = (over: Record<string, unknown> = {}) => ({ ...workOf(DAY), ...over });

const world = (limits?: Parameters<typeof twoTeams>[0]) => twoTeams({ now: () => NOW, ...limits });
const send = (w: World, body: unknown) => requestAs(w.app, w.callers.machineB, "/api/usage", { method: "POST", body });
const activityRows = (w: World, team: "A" | "B") => countOf(w.db, "select count(*) as n from activity where team_id = ?", w.teams[team].id);
const usageRows = (w: World, team: "A" | "B") => countOf(w.db, "select count(*) as n from usage where team_id = ?", w.teams[team].id);
const lastSync = (w: World) => w.db.prepare("select last_sync_at from machines where team_id = ?").pluck().get(w.teams.B.id);

test("a sync's work counts are stored for its machine's team and member, with the usage of the same request", async () => {
  const w = await world();
  const res = await send(w, { records: [record({ date: DAY })], activity: [work()] });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ stored: 1, kept: 0 });
  expect(storedActivity(w.db, w.teams.B.id, MID)).toEqual([work()]);
  expect(w.db.prepare("select member_id from activity").pluck().all()).toEqual([w.teams.B.memberId]);
  expect([activityRows(w, "A"), usageRows(w, "B")]).toEqual([0, 2]);
});

test("a team's sync replaces its own machine's day and leaves the day of the other team's machine of the same id", async () => {
  const w = await world();
  const fromA = await requestAs(w.app, w.callers.machineA, "/api/usage", { method: "POST", body: { records: [], activity: [work({ sessions: 8 })] } });
  expect(fromA.status).toBe(200);
  await send(w, { records: [], activity: [work({ sessions: 3 })] });
  await send(w, { records: [], activity: [work({ sessions: 4 })] });
  expect([storedActivity(w.db, w.teams.A.id, MID), storedActivity(w.db, w.teams.B.id, MID)]).toEqual([[work({ sessions: 8 })], [work({ sessions: 4 })]]);
});

test("a request without work counts is answered and stored exactly as before", async () => {
  const w = await world();
  const res = await send(w, { records: [record({ date: DAY })] });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ stored: 1, kept: 0 });
  expect([activityRows(w, "B"), usageRows(w, "B")]).toEqual([0, 2]);
});

test("a request of work counts alone is stored", async () => {
  const w = await world();
  expect((await send(w, { records: [], activity: [work()] })).status).toBe(200);
  expect(activityRows(w, "B")).toBe(1);
});

describe("a bad work count refuses the whole request, as a bad usage record does", () => {
  const BAD: [string, unknown, string][] = [
    ["an unknown field", work({ prompt: "x" }), "activity[0]: unknown field"],
    ["an unknown account field", work({ account: { kind: "team", id: "x" } }), "activity[0]: unknown account field"],
    ["a negative number", work({ sessions: -1 }), "activity[0]: counts must be non-negative integers within the upload limits"],
    ["a number that is not whole", work({ edits: 1.5 }), "activity[0]: counts must be non-negative integers within the upload limits"],
    ["a huge number", work({ linesAdded: MAX_DAY_LINES + 1 }), "activity[0]: counts must be non-negative integers within the upload limits"],
    ["a personal account", work({ account: { kind: "personal" } }), "activity[0]: work counts are for team and enterprise accounts only"],
    ["more lines in existing files than lines", work({ linesAdded: 5, linesAddedExisting: 6 }), "activity[0]: linesAddedExisting cannot be above linesAdded"],
    ["a date before the window", work({ date: "2023-12-31" }), "activity[0]: date must be from 2024-01-01 to tomorrow"],
    ["a date after tomorrow", work({ date: "2026-11-28" }), "activity[0]: date must be from 2024-01-01 to tomorrow"],
  ];
  test.each(BAD)("%s", async (_name, bad, error) => {
    const w = await world();
    const before = lastSync(w);
    const res = await send(w, { records: [record({ date: DAY })], activity: [bad] });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect([activityRows(w, "B"), usageRows(w, "B"), lastSync(w)]).toEqual([0, 1, before]);
  });

  test("a list that is not a list, and one that names a day and account twice", async () => {
    const w = await world();
    const notAList = await send(w, { records: [], activity: { 0: work() } });
    expect([notAList.status, await notAList.json()]).toEqual([400, { error: "activity must be an array" }]);
    const twice = await send(w, { records: [], activity: [work(), work({ date: "2026-11-24" }), work({ sessions: 9 })] });
    expect([twice.status, await twice.json()]).toEqual([400, { error: "activity[2]: the same day and account twice" }]);
    expect(activityRows(w, "B")).toBe(0);
  });

  test("an empty organisation name beside none is the same account twice: refused, not an error of the server", async () => {
    const w = await world();
    const res = await send(w, { records: [record({ date: DAY })], activity: [work({ account: { kind: "team", org: "" } }), work({ account: { kind: "team" } })] });
    expect([res.status, await res.json()]).toEqual([400, { error: "activity[1]: the same day and account twice" }]);
    expect([activityRows(w, "B"), usageRows(w, "B")]).toEqual([0, 1]);
  });

  test(`more than ${MAX_DAY_ACCOUNTS} accounts for one day and agent`, async () => {
    const w = await world();
    const accounts = Array.from({ length: MAX_DAY_ACCOUNTS + 1 }, (_, i) => work({ account: { kind: "team", org: `Org ${i}` } }));
    const res = await send(w, { records: [], activity: accounts });
    expect([res.status, await res.json()]).toEqual([400, { error: "activity[8]: more than 8 accounts for one day and agent" }]);
    expect((await send(w, { records: [], activity: accounts.slice(1) })).status).toBe(200);
    expect(activityRows(w, "B")).toBe(8);
  });

  test(`more than ${MAX_ACTIVITY_BATCH} work counts`, async () => {
    const w = await world();
    // Two accounts a day: a day holds at most MAX_DAY_ACCOUNTS.
    const many = Array.from({ length: MAX_ACTIVITY_BATCH + 1 }, (_, i) => work({ date: addDays("2024-01-01", i >> 1), account: { kind: "team", org: `Org ${i % 2}` } }));
    const res = await send(w, { records: [], activity: many });
    expect([res.status, await res.json()]).toEqual([400, { error: `at most ${MAX_ACTIVITY_BATCH} activity records` }]);
    expect((await send(w, { records: [], activity: many.slice(1) })).status).toBe(200);
  });
});

test("the work counts are written in the sync's transaction: when a cap refuses the usage, neither is stored", async () => {
  const w = await world({ limits: testLimits(testCaps({ rowsPerMachine: 3 }), { uploadsPerMinute: 10 }) });
  const res = await send(w, { records: [record({ date: DAY }), record({ date: DAY, model: "m2" }), record({ date: DAY, model: "m3" })], activity: [work()] });
  expect(res.status).toBe(409);
  expect([activityRows(w, "B"), usageRows(w, "B")]).toEqual([0, 1]);
  expect((await send(w, { records: [record({ date: DAY })], activity: [work()] })).status).toBe(200);
  expect([activityRows(w, "B"), usageRows(w, "B")]).toEqual([1, 2]);
});

test("work counts count toward the team's budget of records a minute", async () => {
  const w = await world({ limits: testLimits(testCaps(), { uploadsPerMinute: 10, teamUploadRecordsPerMinute: 4 }) });
  expect((await send(w, { records: [record({ date: DAY })], activity: [work(), work({ date: "2026-11-24" })] })).status).toBe(200);
  const refused = await send(w, { records: [], activity: [work()] });
  expect(refused.status).toBe(429);
  expect(((await refused.json()) as { limit: string }).limit).toBe("team-uploads");
});

test("a hosted team's work counts expire with its usage, and one dated before the oldest day kept is not stored", async () => {
  let now = NOW;
  const w = await twoTeams({ now: () => now, limits: testLimits(testCaps(), { uploadsPerMinute: 10, usageDaysKept: 30 }) });
  expect((await send(w, { records: [], activity: [work({ date: "2026-10-26" }), work({ date: "2026-10-27" })] })).status).toBe(200);
  expect(storedActivity(w.db, w.teams.B.id, MID).map((r) => r.date)).toEqual(["2026-10-27"]);
  now += 86_400_000;
  expect((await send(w, { records: [], activity: [work()] })).status).toBe(200);
  expect(storedActivity(w.db, w.teams.B.id, MID).map((r) => r.date)).toEqual([DAY]);
});

describe("a self-hosted server", () => {
  selfHosted.useFreshApp();

  test("stores work counts too, and still takes a request without them", async () => {
    const { token } = await selfHosted.register();
    const sent = await selfHosted.post("/api/usage", { records: [record()], activity: [work()] }, selfHosted.bearer(token));
    expect([sent.status, await sent.json()]).toEqual([200, { stored: 1, kept: 0 }]);
    expect(countOf(selfHosted.db, "select count(*) as n from activity")).toBe(1);
    const plain = await selfHosted.post("/api/usage", { records: [record()] }, selfHosted.bearer(token));
    expect([plain.status, await plain.json()]).toEqual([200, { stored: 1, kept: 0 }]);
    expect(countOf(selfHosted.db, "select count(*) as n from activity")).toBe(1);
  });
});
