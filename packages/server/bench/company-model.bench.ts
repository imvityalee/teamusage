import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { buildCompany } from "../src/company-model.js";
import { openCompanyBench, TODAY } from "./company-seed.js";
import { line, timeRuns } from "./timing.js";

// The database is kept at COMPANY_BENCH_DB when that is set (built on the first run, read on later ones); without it
// the bench builds a throwaway one. It is the database of `company.bench.ts`.
test("timing: the whole company view, 200 members, two years kept", () => {
  const kept = process.env.COMPANY_BENCH_DB;
  const dir = kept === undefined ? mkdtempSync(join(tmpdir(), "teamusage-bench-")) : undefined;
  try {
    const { db, team, built } = openCompanyBench(kept ?? join(dir!, "company.db"));
    console.log(`database ${built ? "built" : "reused"}: team ${team}`);
    for (const scoreAccounts of ["all", "company"] as const) {
      let connected = 0;
      const timing = timeRuns(() => (connected = buildCompany(db, team, TODAY, { scoreAccounts }).tiles.connected));
      expect(connected).toBe(200);
      console.log(line(`build company, ${scoreAccounts} accounts`, timing));
    }
    db.close();
  } finally {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});
