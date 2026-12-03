import { expect, test } from "vitest";
import { offenders } from "./source-files.fixture.js";

test("only the team data layer, the stats rows, the operator's list, the groups and the upgrade steps write SQL on members, machines or usage", () => {
  expect(offenders(/\b(from|into|update|join)\s+(members|machines|usage)\b/i, ["team-data.ts", "team-usage.ts", "team-retention.ts", "team-removal.ts", "stats-rows.ts", "operator-teams.ts", "groups.ts", "migrations/"])).toEqual([]);
});
test("only a self-hosted server resolves the single team", () => {
  expect(offenders(/ensureSingleTeam/, ["teams.ts", "main.ts", "admin-self-hosted.ts"])).toEqual([]);
});
