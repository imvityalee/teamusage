import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import { work } from "./activity.fixture.js";
import { MID, record } from "./app.fixture.js";
import { countOf } from "./db.js";
import { testCaps, testLimits } from "./hosted.fixture.js";
import { countRowOf, requestAs, twoTeams, type World } from "./hosted.two-teams.fixture.js";
import { forTeam } from "./team-data.js";
import type { TeamLimits } from "./team-limits.js";

// The caps on a machine's and a team's rows hold its work counts too. Team B's machine sends; each team begins with one
// usage row, added on the day of the test. Every cap of a test has a value of its own.

const NOW = Date.parse("2026-11-26T10:30:00.000Z");
const DAY = "2026-11-25";
/** `n` work counts, one a day, the days going back from `DAY` moved back by `skip`. */
const days = (n: number, skip = 0) => Array.from({ length: n }, (_, i) => work(addDays(DAY, -(i + skip))));

const world = (caps: Partial<TeamLimits>, over: Parameters<typeof testLimits>[1] = {}, now: () => number = () => NOW) =>
  twoTeams({ now, limits: testLimits(testCaps(caps), { uploadsPerMinute: 20, ...over }) });
const send = (w: World, activity: unknown[], records: unknown[] = [], team: "A" | "B" = "B") =>
  requestAs(w.app, w.callers[`machine${team}`], "/api/usage", { method: "POST", body: { records, activity } });
const rows = (w: World, table: "usage" | "activity", team: "A" | "B" = "B") =>
  countOf(w.db, `select count(*) as n from ${table} where team_id = ?`, w.teams[team].id);
const held = (w: World, team: "A" | "B" = "B") => rows(w, "usage", team) + rows(w, "activity", team);
const counted = (w: World, team: "A" | "B" = "B") => (countRowOf(w.db, w.teams[team].id) as { rows: number }).rows;
const answer = async (res: Response) => [res.status, await res.json()];

test("a machine's cap holds its usage rows and its work counts together", async () => {
  const w = await world({ rowsPerMachine: 4, rowsPerTeam: 50, rowsAddedPerDay: 60 });
  expect((await send(w, days(3))).status).toBe(200);
  expect(await answer(await send(w, days(1, 3)))).toEqual([409, { error: "this machine has reached its limit of 4 usage rows", limit: "machine-rows" }]);
  expect(await answer(await send(w, [], [record({ date: DAY })]))).toEqual([409, { error: "this machine has reached its limit of 4 usage rows", limit: "machine-rows" }]);
  expect([rows(w, "activity"), rows(w, "usage")]).toEqual([3, 1]);
  // A day sent again adds no row.
  expect((await send(w, [work(DAY, { edits: 31 })])).status).toBe(200);
});

test("a team's cap holds its work counts too, and only its own", async () => {
  const w = await world({ rowsPerMachine: 40, rowsPerTeam: 5, rowsAddedPerDay: 60 });
  expect((await send(w, days(3), [], "A")).status).toBe(200);
  expect((await send(w, days(4))).status).toBe(200);
  expect(await answer(await send(w, days(1, 4)))).toEqual([409, { error: "this team has reached its limit of 5 usage rows", limit: "team-rows" }]);
  expect([rows(w, "activity"), rows(w, "activity", "A")]).toEqual([4, 3]);
});

test("the rows a team may add in a day count its work counts too", async () => {
  const w = await world({ rowsPerMachine: 40, rowsPerTeam: 50, rowsAddedPerDay: 6 });
  expect((await send(w, days(5))).status).toBe(200);
  const refused = await send(w, days(1, 5));
  expect(await answer(refused)).toEqual([429, { error: "this team has added too many usage rows today; try again tomorrow", limit: "team-rows-per-day" }]);
  expect(refused.headers.get("retry-after")).toBe("48600");
  expect(rows(w, "activity")).toBe(5);
});

test("three lists of many accounts and days do not pass caps of 2, 3 and 4: nothing of them is stored", async () => {
  const w = await world({ rowsPerMachine: 2, rowsPerTeam: 3, rowsAddedPerDay: 4 });
  for (const skip of [0, 10, 20]) {
    const accounts = days(8, skip).flatMap((day) => [day, { ...day, account: { kind: "enterprise", org: "Globex" } }]);
    expect((await send(w, accounts)).status).toBe(409);
  }
  expect(rows(w, "activity")).toBe(0);
});

test("of two requests open together that each fill the machine's cap, one is stored", async () => {
  const w = await world({ rowsPerMachine: 4, rowsPerTeam: 50, rowsAddedPerDay: 60 });
  const answers = await Promise.all([send(w, days(3)), send(w, days(3, 3))]);
  expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
  expect(rows(w, "activity")).toBe(3);
});

test("the team's count follows its work counts: added, replaced by fewer, expired and removed with a machine", async () => {
  let now = NOW;
  const w = await world({ rowsPerMachine: 40, rowsPerTeam: 6, rowsAddedPerDay: 60 }, { usageDaysKept: 30 }, () => now);
  const globex = work(DAY, { account: { kind: "enterprise", org: "Globex" } });
  expect((await send(w, days(1), [], "A")).status).toBe(200);
  expect((await send(w, [work(DAY), globex, ...days(2, 1)], [record({ date: DAY })])).status).toBe(200);
  expect([held(w), counted(w)]).toEqual([6, 6]);
  expect((await send(w, days(1, 3))).status).toBe(409);
  // The day sent again with one account less frees a row of the cap.
  expect((await send(w, [work(DAY)])).status).toBe(200);
  expect([held(w), counted(w)]).toEqual([5, 5]);
  expect((await send(w, days(1, 3))).status).toBe(200);
  // A month on, the next uploads drop what expired: every usage row and work count the team held.
  now += 31 * 86_400_000;
  expect((await send(w, [])).status).toBe(200);
  expect((await send(w, [work(addDays(DAY, 31))])).status).toBe(200);
  expect([rows(w, "activity"), held(w), counted(w)]).toEqual([1, 1, 1]);
  forTeam(w.db, w.teams.B.id).remove({ members: [], machines: [MID] });
  expect([held(w), counted(w), held(w, "A"), counted(w, "A")]).toEqual([0, 0, 2, 2]);
});
