import { describe, expect, test } from "vitest";
import { noon } from "../site/noon.fixture.js";
import { FIRST_DIRECTION, isTeamList, matchTeams, ownerHandle, sortRows, toRows, type TeamSort } from "./rows.js";
import { TODAY, team } from "./teams.fixture.js";

const COLUMNS = Object.keys(FIRST_DIRECTION) as TeamSort["by"][];

describe("the stale rule", () => {
  test.each([
    { what: "a team with machines that synced today", over: { machines: 2, lastSyncAt: noon("2026-11-28") }, stale: false },
    { what: "a team with machines that synced 6 days ago", over: { machines: 2, lastSyncAt: noon("2026-11-22") }, stale: false },
    { what: "a team with machines that last synced 7 days ago", over: { machines: 2, lastSyncAt: noon("2026-11-21") }, stale: true },
    { what: "a team with machines that synced a year ago", over: { machines: 1, lastSyncAt: noon("2025-11-28") }, stale: true },
    { what: "a team with machines and no sync ever", over: { machines: 3, lastSyncAt: null }, stale: true },
    { what: "a team with no machine, so no sync", over: { machines: 0, lastSyncAt: null }, stale: false },
  ])("$what: stale is $stale", ({ over, stale }) => {
    const [row] = toRows([team(1, over)], TODAY);
    expect(row?.stale).toBe(stale);
  });

  test("it counts from the day passed in, not from the clock", () => {
    const synced = team(1, { machines: 1, lastSyncAt: noon("2026-11-21") });
    expect(toRows([synced], "2026-11-27")[0]?.stale).toBe(false);
    expect(toRows([synced], "2026-11-28")[0]?.stale).toBe(true);
  });

  test("a row keeps every field of its team", () => {
    const one = team(3);
    expect(toRows([one], TODAY)[0]).toEqual({ ...one, stale: false });
  });
});

describe("sorting", () => {
  const rows = toRows(
    [
      team(1, { name: "Beta", owner: "carol", createdAt: noon("2026-03-02"), members: 5, machines: 50, usageRows: 500, lastSyncAt: noon("2026-11-20") }),
      team(2, { name: "alpha", owner: "Bob", createdAt: noon("2026-01-05"), members: 9, machines: 20, usageRows: 900, lastSyncAt: null }),
      team(3, { name: "Gamma", owner: null, createdAt: noon("2026-06-09"), members: 1, machines: 70, usageRows: 100, lastSyncAt: noon("2026-11-27") }),
    ],
    TODAY,
  );
  const ids = (sort: TeamSort) => sortRows(rows, sort, "en").map((r) => r.name);

  const ascending: Record<TeamSort["by"], string[]> = {
    name: ["alpha", "Beta", "Gamma"],
    owner: ["Gamma", "alpha", "Beta"],
    created: ["alpha", "Beta", "Gamma"],
    members: ["Gamma", "Beta", "alpha"],
    machines: ["alpha", "Beta", "Gamma"],
    rows: ["Gamma", "Beta", "alpha"],
    lastSync: ["alpha", "Beta", "Gamma"],
  };

  test("the table has a sort for each of the seven columns", () => {
    expect(COLUMNS.sort()).toEqual(Object.keys(ascending).sort());
  });

  test.each(COLUMNS)("%s sorts ascending and descending", (by) => {
    expect(ids({ by, dir: "asc" })).toEqual(ascending[by]);
    expect(ids({ by, dir: "desc" })).toEqual([...ascending[by]].reverse());
  });

  test("a name is compared in the language's own order and without regard to case", () => {
    const names = toRows([team(1, { name: "Ёж" }), team(2, { name: "Яма" }), team(3, { name: "Арбуз" })], TODAY);
    expect(sortRows(names, { by: "name", dir: "asc" }, "ru").map((r) => r.name)).toEqual(["Арбуз", "Ёж", "Яма"]);
  });

  test.each(COLUMNS)("%s: teams with an equal value come in the order of their id, in both directions", (by) => {
    const same = toRows([team(30, { id: "cccc000000000000" }), team(10, { id: "aaaa000000000000" }), team(20, { id: "bbbb000000000000" })], TODAY).map((r) => ({
      ...r,
      name: "Same",
      owner: "same",
      createdAt: noon("2026-05-05"),
      members: 4,
      machines: 4,
      usageRows: 4,
      lastSyncAt: noon("2026-11-01"),
    }));
    for (const dir of ["asc", "desc"] as const) {
      expect(sortRows(same, { by, dir }, "en").map((r) => r.id)).toEqual(["aaaa000000000000", "bbbb000000000000", "cccc000000000000"]);
    }
  });

  test("it returns a new array and leaves the rows as they were", () => {
    const before = rows.map((r) => r.id);
    const sorted = sortRows(rows, { by: "members", dir: "desc" }, "en");
    expect(sorted).not.toBe(rows);
    expect(rows.map((r) => r.id)).toEqual(before);
  });

  test("a column starts the way people read it: names from A, the rest newest or largest first", () => {
    expect(FIRST_DIRECTION).toEqual({ name: "asc", owner: "asc", created: "desc", members: "desc", machines: "desc", rows: "desc", lastSync: "desc" });
  });
});

describe("search", () => {
  const rows = toRows(
    [
      team(1, { name: "Platform Core", owner: "Alice-Dev" }),
      team(2, { name: "Платформа", owner: "bob" }),
      team(3, { name: "Data", owner: null, id: "feedfacefeedface" }),
    ],
    TODAY,
  );
  const found = (query: string) => matchTeams(rows, query).map((r) => r.name);

  test.each([
    ["part of a name", "form", ["Platform Core"]],
    ["a name in any case", "PLATFORM CORE", ["Platform Core"]],
    ["a Cyrillic name in any case", "ПЛАТФОРМ", ["Платформа"]],
    ["part of a login", "ice-d", ["Platform Core"]],
    ["a login in any case", "BOB", ["Платформа"]],
    ["a query with spaces around it", "   data  ", ["Data"]],
    ["nothing", "zzz", []],
  ])("%s", (_what, query, names) => {
    expect(found(query)).toEqual(names);
  });

  test("an empty or blank query keeps every team, in a new array", () => {
    expect(found("")).toEqual(["Platform Core", "Платформа", "Data"]);
    expect(found("   ")).toHaveLength(3);
    expect(matchTeams(rows, "")).not.toBe(rows);
  });

  test("a query is plain text: it is not a pattern and it does not match a team's id", () => {
    expect(found(".*")).toEqual([]);
    expect(found("(")).toEqual([]);
    expect(found("feedface")).toEqual([]);
  });

  test("a team without an owner is not found by a dash or the word null", () => {
    expect(found("—")).toEqual([]);
    expect(found("null")).toEqual([]);
  });
});

describe("an owner is searched as the table writes it", () => {
  const rows = toRows(
    [
      team(1, { name: "Platform Core", owner: "maximilian-konstanti" }),
      team(2, { name: "Data", owner: "bob" }),
      team(3, { name: "Night shift", owner: null }),
    ],
    TODAY,
  );
  const found = (query: string) => matchTeams(rows, query).map((r) => r.name);

  test("the owner is written as @login", () => {
    expect(ownerHandle("maximilian-konstanti")).toBe("@maximilian-konstanti");
  });

  test.each(["@max", "max", "MAX", "@MAXIMILIAN-KONSTANTI"])("%s finds the owner's team", (query) => {
    expect(found(query)).toEqual(["Platform Core"]);
  });

  test("@ alone finds every team that has an owner and none without one", () => {
    expect(found("@")).toEqual(["Platform Core", "Data"]);
  });

  test("@ marks the start of the login: @night does not find the owner knight, night does", () => {
    const knight = toRows([team(1, { name: "Data", owner: "knight" })], TODAY);
    expect(matchTeams(knight, "@night")).toEqual([]);
    expect(matchTeams(knight, "night").map((r) => r.owner)).toEqual(["knight"]);
  });

  test("a name that holds @ is matched as typed, with or without an owner", () => {
    const named = toRows([team(1, { name: "ops@night", owner: null }), team(2, { name: "Data", owner: "nightowl" })], TODAY);
    expect(matchTeams(named, "ops@n").map((r) => r.name)).toEqual(["ops@night"]);
    expect(matchTeams(named, "@night").map((r) => r.name)).toEqual(["ops@night", "Data"]);
  });
});

describe("the answer of the list", () => {
  const good = { teams: [team(1), team(2, { owner: null, lastSyncAt: null })], maxTeams: 50 };

  test("an answer of the route's shape is a team list", () => {
    expect(isTeamList(good)).toBe(true);
    expect(isTeamList({ teams: [], maxTeams: 1 })).toBe(true);
  });

  test.each([
    ["null", null],
    ["a string", "teams"],
    ["no maxTeams", { teams: [] }],
    ["a maxTeams that is a string", { teams: [], maxTeams: "50" }],
    ["teams that is not a list", { teams: {}, maxTeams: 50 }],
    ["a team that is a string", { teams: ["x"], maxTeams: 50 }],
    ["a team with no name", { teams: [{ ...team(1), name: undefined }], maxTeams: 50 }],
    ["a team whose members is a string", { teams: [{ ...team(1), members: "2" }], maxTeams: 50 }],
    ["a team whose owner is a number", { teams: [{ ...team(1), owner: 7 }], maxTeams: 50 }],
    ["a team whose lastSyncAt is a number", { teams: [{ ...team(1), lastSyncAt: 7 }], maxTeams: 50 }],
    ["a team whose createdAt is missing", { teams: [{ ...team(1), createdAt: undefined }], maxTeams: 50 }],
  ])("%s is not", (_what, value) => {
    expect(isTeamList(value)).toBe(false);
  });
});
