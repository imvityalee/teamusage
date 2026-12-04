import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { workDayRows } from "../src/activity-rows.js";
import { companyMembers } from "../src/company-members.js";
import { memberDayRows } from "../src/company-rows.js";
import { memberPlanRows } from "../src/company-plan-rows.js";
import { modelTokenRows } from "../src/company-window.js";
import { LARGE_ROWS, openCompanyBench, TODAY } from "./company-seed.js";
import { line, timeRuns } from "./timing.js";

/** The trend's range (the first day of the fifth month before December 2026) and the score's 28 days. */
const SIX_MONTHS = { from: "2026-07-01", to: TODAY };
const WINDOW = { from: "2026-11-06", to: TODAY };
const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };

// The database is kept at COMPANY_BENCH_DB when that is set (built on the first run, read on later ones); without it
// the bench builds a throwaway one.
test("timing: the company view's reads, 200 members, two years kept", () => {
  const kept = process.env.COMPANY_BENCH_DB;
  const dir = kept === undefined ? mkdtempSync(join(tmpdir(), "teamusage-bench-")) : undefined;
  try {
    const { db, team, built } = openCompanyBench(kept ?? join(dir!, "company.db"));
    const count = (table: string) => (db.prepare(`select count(*) as n from ${table} where team_id = ?`).get(team) as { n: number }).n;
    expect({ usage: count("usage"), activity: count("activity"), members: count("members") }).toEqual({ ...LARGE_ROWS, members: 200 });
    console.log(`database ${built ? "built" : "reused"}: team ${team}, ${LARGE_ROWS.usage} usage rows, ${LARGE_ROWS.activity} activity rows`);

    let rows = 0;
    const timed = (label: string, read: () => unknown[]) => console.log(`${line(label, timeRuns(() => (rows = read().length)))}, ${rows} rows`);
    timed("member days, six months, all accounts", () => memberDayRows(db, team, SIX_MONTHS, "all"));
    expect(rows).toBe(200 * 156);
    timed("member days, six months, company accounts", () => memberDayRows(db, team, SIX_MONTHS, "company"));
    timed("member days, 28 days, all accounts", () => memberDayRows(db, team, WINDOW, "all"));
    expect(rows).toBe(200 * 28);
    timed("work days, six months", () => workDayRows(db, team, SIX_MONTHS));
    expect(rows).toBe(200 * 156);
    timed("work days, 28 days", () => workDayRows(db, team, WINDOW));
    timed("tokens by agent and model, 28 days", () => modelTokenRows(db, team, WINDOW));
    expect(rows).toBe(2);
    timed("tokens by agent and model, six months", () => modelTokenRows(db, team, SIX_MONTHS));
    timed("member plans, the window and the month before", () => memberPlanRows(db, team, { window: WINDOW, month: NOVEMBER }).window);
    expect(rows).toBe(400);
    timed("members, senders of six months", () => companyMembers(db, team, SIX_MONTHS));
    expect(rows).toBe(200);
    db.close();
  } finally {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});
