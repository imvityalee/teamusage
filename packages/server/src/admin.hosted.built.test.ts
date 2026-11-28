import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { openDb, type Db } from "./db.js";
import { markHostedDatabase } from "./db-mode.js";
import { hostedTeam } from "./hosted.fixture.js";
import { forTeam } from "./team-data.js";
import { ensureSingleTeam } from "./teams.js";

const admin = fileURLToPath(new URL("../dist/admin.js", import.meta.url));
const built = existsSync(admin);

describe.skipIf(!built)(built ? "the built admin binary" : "the built admin binary (skipped: run `pnpm --filter @teamusage/server build` first, dist/ is absent)", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** A data directory whose database `fill` wrote; returns the directory. */
  const dataDir = (fill: (db: Db) => void): string => {
    const dir = mkdtempSync(join(tmpdir(), "tu-admin-bin-"));
    dirs.push(dir);
    const db = openDb(join(dir, "teamusage.sqlite"));
    fill(db);
    db.close();
    return dir;
  };
  const runBin = (dir: string, args: string[]) =>
    spawnSync(admin, args, { env: { PATH: process.env.PATH, TEAMUSAGE_DATA_DIR: dir }, encoding: "utf8" });

  test("teams on a hosted server's file prints its team", () => {
    let publicId = "";
    const dir = dataDir((db) => {
      markHostedDatabase(db);
      publicId = hostedTeam(db, { githubId: 9201, login: "kit" }, "members", "Kestrel Works").team.publicId;
    });
    const r = runBin(dir, ["teams"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(new RegExp(`^${publicId}  Kestrel Works  owner @kit  created \\d{4}-\\d{2}-\\d{2}  0 members  0 machines  0 rows  last sync never\\n$`));
  });

  test("members on a self-hosted server's file prints what it printed before", () => {
    const machineId = "a".repeat(32);
    const dir = dataDir((db) => {
      forTeam(db, ensureSingleTeam(db)).registerMachine({ name: "Ann", email: "ann@x.com", machineId, machineLabel: "mbp" });
    });
    const r = runBin(dir, ["members"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`Ann <ann@x.com>\n  ${machineId}  mbp  last sync never\n`);
  });
});
