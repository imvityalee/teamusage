import { describe, expect, test } from "vitest";
import { run } from "./admin.fixture.js";
import { removeInSlices } from "./admin-removal.js";
import { openDb, type Db } from "./db.js";
import { recordsOf } from "./hosted.fixture.js";
import { allTeams } from "./operator-teams.js";
import { forTeam } from "./team-data.js";
import { ensureSingleTeam } from "./teams.js";

/** Runs `removeInSlices` on a slice that answers `answers` in turn; returns the rows removed, the slice sizes asked and the pauses. */
function slices(answers: number[]) {
  const asked: number[] = [];
  const pauses = { n: 0 };
  const removed = removeInSlices(
    (most) => {
      asked.push(most);
      return answers[asked.length - 1]!;
    },
    () => pauses.n++,
  );
  return { removed, asked, pauses: pauses.n };
}

test("slices are taken until one is not full, with a pause after each full one", () => {
  expect(slices([5000, 5000, 120])).toEqual({ removed: 10120, asked: [5000, 5000, 5000], pauses: 2 });
});

test("an empty first slice ends the removal without a pause", () => {
  expect(slices([0])).toEqual({ removed: 0, asked: [5000], pauses: 0 });
});

test("a full slice followed by an empty one pauses once", () => {
  expect(slices([5000, 0])).toEqual({ removed: 5000, asked: [5000, 5000], pauses: 1 });
});

describe("on a self-hosted database", () => {
  const ROWS = 12_000;
  const MACHINE = "c".repeat(32);

  /** The single team with one member whose machine holds ROWS usage rows, uploaded through the product's upsert. */
  function selfHosted(): Db {
    const db = openDb(":memory:");
    const team = forTeam(db, ensureSingleTeam(db));
    const { memberId } = team.registerMachine({ name: "Ann", email: "ann@x.com", machineId: MACHINE, machineLabel: "mbp" });
    team.upsertUsage({ memberId, machineId: MACHINE }, recordsOf(ROWS));
    return db;
  }

  test.each([
    { argv: ["remove-member", "ann@x.com"], line: "member removed" },
    { argv: ["remove-machine", MACHINE], line: "machine removed" },
  ])("$argv.0 of 12,000 rows takes them in slices, pausing twice", ({ argv, line }) => {
    const db = selfHosted();
    const pauses = { n: 0 };
    expect(run(db, argv, {}, () => pauses.n++)).toEqual({ code: 0, lines: [line] });
    expect(pauses.n).toBe(2);
    expect(db.prepare("select count(*) as n from usage").get()).toEqual({ n: 0 });
  });

  test("a remove-member stopped after its first slice leaves the member, a true counter and the rest, which the same command removes", () => {
    const db = selfHosted();
    const stop = () => {
      throw new Error("stopped");
    };
    expect(() => run(db, ["remove-member", "ann@x.com"], {}, stop)).toThrow("stopped");
    expect(run(db, ["members"]).lines[0]).toBe("Ann <ann@x.com>");
    expect(db.prepare("select count(*) as n from usage").get()).toEqual({ n: ROWS - 5000 });
    expect(allTeams(db)[0]!.usageRows).toBe(ROWS - 5000);
    expect(run(db, ["remove-member", "ann@x.com"])).toEqual({ code: 0, lines: ["member removed"] });
  });
});
