import type { ActivityRecord } from "@teamusage/shared";
import { beforeEach, expect, test } from "vitest";
import { storedActivity } from "./activity-store.js";
import { twoTeams, type Person } from "./company.fixture.js";
import { forTeam } from "./team-data.js";
import { dropExpiredUsage } from "./team-retention.js";

// Work counts are kept as long as usage. Team B acts (id 2, members 3 and 4).

const TODAY = "2026-11-26";
const EDGE = "2024-11-26"; // 730 days before TODAY: the oldest day kept
const PAST = "2024-11-25";
const OLDER = "2024-11-24";
const noonOf = (day: string) => () => `${day}T12:00:00.000Z`;

const work = (date: string): ActivityRecord => ({
  date, agent: "claude", account: { kind: "team", org: "Acme" }, sessions: 1, edits: 2, linesAdded: 3, linesAddedExisting: 1, linesRemoved: 4,
});

let w: ReturnType<typeof twoTeams>;
beforeEach(() => {
  w = twoTeams();
});

/** Stores work counts as a sync does, in a team that keeps `daysKept` days (every day when undefined). */
const sync = (team: number, who: Person, days: string[], daysKept?: number) =>
  forTeam(w.db, team, { clock: noonOf(TODAY), daysKept }).upsertUsage(who, [], { activity: days.map(work) });
const datesOf = (team: number, who: Person) => storedActivity(w.db, team, who.machineId).map((r) => r.date);

test("a sync of a team that keeps 730 days sets aside the work counts dated before the oldest day kept", () => {
  sync(w.B, w.bea, [PAST, EDGE, TODAY], 730);
  expect(datesOf(w.B, w.bea)).toEqual([EDGE, TODAY]);
});

test("the team's next sync drops its expired work counts, of every machine, and no other team's", () => {
  sync(w.B, w.bea, [PAST, EDGE]);
  sync(w.B, w.bob, [OLDER]);
  sync(w.A, w.ann, [PAST]);
  sync(w.B, w.bea, [], 730);
  expect([datesOf(w.B, w.bea), datesOf(w.B, w.bob), datesOf(w.A, w.ann)]).toEqual([[EDGE], [], [PAST]]);
});

test("at most `most` expired work counts are dropped at a time, the oldest first", () => {
  sync(w.B, w.bea, [OLDER, PAST, EDGE]);
  expect(dropExpiredUsage(w.db, w.B, EDGE, 1)).toBe(0); // the answer counts usage rows only
  expect(datesOf(w.B, w.bea)).toEqual([PAST, EDGE]);
  dropExpiredUsage(w.db, w.B, EDGE, 1);
  dropExpiredUsage(w.db, w.B, EDGE, 1);
  expect(datesOf(w.B, w.bea)).toEqual([EDGE]);
});

test("a team that keeps everything drops nothing", () => {
  sync(w.B, w.bea, [OLDER]);
  sync(w.B, w.bea, [TODAY]);
  expect(datesOf(w.B, w.bea)).toEqual([OLDER, TODAY]);
});
