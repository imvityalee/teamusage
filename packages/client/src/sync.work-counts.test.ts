import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { createdAt, day, LOGINS, makeProjectsDir, NOW, removeProjectsDir, SECRETS } from "./activity/activity.fixture.js";
import { collectActivity } from "./activity/collect-activity.js";
import { privateStrings, writeEverything } from "./activity/privacy.fixture.js";
import { configPath, updateConfigFile } from "./config.js";
import { INVITE, deps as baseDeps, makeConfigHome, rec, removeConfigHome, type DepsOverride } from "./sync.fixture.js";
import { ACME, reading, savedConfig as saved, work } from "./sync.work.fixture.js";
import { sync } from "./sync.js";
import { countRows, startServer, type TestServer } from "./test-server.js";
import { clientVersion } from "./version.js";
import { WORK_COUNTS_LEFT_OUT } from "./work-counts.js";

// A sync sends the work counts of the session logs with its usage records. The logs are the hand-written ones of the
// reader's privacy tests; the server is a real one.

let home: string;
let dir: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;

beforeEach(async () => {
  home = makeConfigHome();
  dir = makeProjectsDir();
  srv = await startServer(INVITE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
  removeProjectsDir(dir);
});

/** The reader over the fixture logs, as the machine that has seen the fixture's logins. */
const readFixtureLogs: DepsOverride["collectActivity"] = (asked) => collectActivity({ ...asked, projectsDir: dir, logins: LOGINS, createdAt });
const deps = (over: DepsOverride = {}) => baseDeps(srv.url, { today: () => day(25), now: () => NOW, collectActivity: readFixtureLogs, ...over });
const uploads = () => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith("/api/usage"));
const bodies = () => uploads().map(([, init]) => JSON.parse(String(init?.body)));
const lines = (d: ReturnType<typeof deps>) => d.log.mock.calls.map(([line]) => String(line));
const stored = () => srv.db.prepare("select date, account_org as org, sessions, edits, lines_added as added from activity order by date, org").all();

const SENT = [
  { date: day(10), agent: "claude", account: { kind: "enterprise", org: "Globex", plan: "enterprise" }, sessions: 1, edits: 1, linesAdded: 1, linesAddedExisting: 1, linesRemoved: 0 },
  { date: day(10), agent: "claude", account: { kind: "team", org: "Acme", plan: "team_premium" }, sessions: 1, edits: 4, linesAdded: 4, linesAddedExisting: 2, linesRemoved: 1 },
  { date: day(11), agent: "claude", account: { kind: "team", org: "Acme", plan: "team_premium" }, sessions: 1, edits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 },
];

test("a sync sends the work counts in the request of its usage records, and the server stores them", async () => {
  writeEverything(dir);
  const res = await sync({ deps: deps() });
  expect(res).toMatchObject({ records: 3, stored: 3, kept: 0 });
  expect(bodies()).toHaveLength(1);
  expect(Object.keys(bodies()[0])).toEqual(["records", "activity"]);
  expect(bodies()[0].activity).toEqual(SENT);
  expect(stored()).toEqual([
    { date: day(10), org: "Acme", sessions: 1, edits: 4, added: 4 },
    { date: day(10), org: "Globex", sessions: 1, edits: 1, added: 1 },
    { date: day(11), org: "Acme", sessions: 1, edits: 0, added: 0 },
  ]);
});

test("nothing of the logs but the counts leaves the machine: no prompt, path, branch, command, code, e-mail or id in any request or printed line", async () => {
  writeEverything(dir);
  // A machine logged in to Acme: the first sync reads every log, sends every day and labels the Claude history by itself.
  const d = deps({ accounts: () => ({ claude: ACME, codex: null }), claudeOrganisationId: () => SECRETS.acme, collect: async () => [rec(0, { date: day(10) }), rec(2, { date: day(12) })] });
  await sync({ dryRun: true, deps: d });
  await sync({ deps: d });
  expect(saved()).toMatchObject({ claudeHistoryLabelled: true, workCountsBackfilled: true });
  expect(uploads()).toHaveLength(2); // the plain pass and the history pass
  expect(lines(d).filter((line) => line === "Labels Claude history as Team · Acme · Premium.")).toHaveLength(2);
  expect(lines(d)).toContain("1 day stays unlabelled: the session logs show another login on it."); // the day of Globex and the personal login

  const requests = fetchSpy.mock.calls.map(([url, init]) => `${String(url)} ${JSON.stringify(init?.headers)} ${String(init?.body)}`);
  const left = [...requests, ...lines(d)].join("\n");
  const secrets = privateStrings(dir);
  expect(secrets.length).toBeGreaterThan(20);
  for (const secret of secrets) expect(left).not.toContain(secret);
  expect(requests.join("\n")).toContain('"org":"Acme"'); // the search does find what is sent
  expect(lines(d).join("\n")).toContain('"org": "Acme"'); // and what is printed
});

test("a reader that fails changes nothing of the token sync: the same records are sent, without work counts, and one line says so", async () => {
  const d = deps({ collectActivity: async () => { throw new Error("no"); } });
  const res = await sync({ deps: d });
  expect(res).toEqual({ days: 3, agents: ["claude", "codex"], records: 3, stored: 3, kept: 0, outOfWindow: 0 });
  expect(bodies().map((b) => Object.keys(b))).toEqual([["records"]]);
  expect(lines(d).filter((line) => line === WORK_COUNTS_LEFT_OUT)).toHaveLength(1);
  expect(JSON.parse(readFileSync(configPath(), "utf8")).lastSuccessfulSync).toBe(day(25));
  const quiet = deps({ collectActivity: async () => { throw new Error("no"); } });
  expect(await sync({ quiet: true, deps: quiet })).toMatchObject({ stored: 3 });
  expect(quiet.log).not.toHaveBeenCalled();
});

test("a later sync reads only the logs changed inside its window and sends only the window's days", async () => {
  await sync({ deps: deps({ collectActivity: async () => reading() }) });
  updateConfigFile({ lastSuccessfulSync: day(24) });
  const collectActivity = vi.fn<NonNullable<DepsOverride["collectActivity"]>>(async () => reading([work(day(21)), work(day(22)), work(day(25))]));
  await sync({ deps: deps({ collectActivity }) });
  // the window starts on the 22nd
  expect(collectActivity).toHaveBeenCalledWith(expect.objectContaining({ modifiedSince: new Date(2026, 10, 21).getTime(), daysNotOf: undefined }));
  expect(bodies().at(-1).activity.map((a: { date: string }) => a.date)).toEqual([day(22), day(25)]);
});

test("a second sync of a day replaces what the first stored for it", async () => {
  await sync({ deps: deps({ collectActivity: async () => reading([work(day(24), { account: { kind: "team", org: "Acme" } })]) }) });
  await sync({ deps: deps({ collectActivity: async () => reading([work(day(24), { edits: 31 })]) }) });
  expect(stored()).toEqual([{ date: day(24), org: "Acme", sessions: 2, edits: 31, added: 400 }]);
});

test("--dry-run prints the work counts it would send and the reader's tally, and sends nothing", async () => {
  writeEverything(dir);
  const d = deps();
  await sync({ dryRun: true, deps: d });
  expect(fetchSpy).not.toHaveBeenCalled();
  const printed = lines(d);
  const body = JSON.parse(printed.find((line) => line.startsWith("{"))!);
  expect(body.activity).toEqual(SENT);
  expect(printed.filter((line) => line.startsWith("Not counted"))).toEqual([]); // the fixture's logs leave nothing out
  expect(printed).toContain(`Each request names this client and its version (teamusage/${clientVersion()}).`);
  expect(countRows(srv.db, "machines")).toBe(0);
});

test("a sync names the client's version, and the server keeps it on the machine", async () => {
  await sync({ deps: deps() });
  for (const [, init] of fetchSpy.mock.calls) expect(new Headers(init?.headers).get("User-Agent")).toBe(`teamusage/${clientVersion()}`);
  expect(srv.db.prepare("select client_version from machines").pluck().all()).toEqual([clientVersion()]);
});
