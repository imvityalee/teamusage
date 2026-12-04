import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { at, createdAt, LOGINS, makeProjectsDir, owner, removeProjectsDir, said, SECRETS, writeLog } from "./activity/activity.fixture.js";
import { collectActivity } from "./activity/collect-activity.js";
import { updateConfigFile } from "./config.js";
import { INVITE, deps as baseDeps, makeConfigHome, rec, removeConfigHome, type DepsOverride } from "./sync.fixture.js";
import { ACME, labelsOn, reading, savedConfig as saved } from "./sync.work.fixture.js";
import { sync } from "./sync.js";
import { startServer, type TestServer } from "./test-server.js";

// The first sync labels the Claude history with the current login by itself, except the days on which the session
// logs show another login. Today is 2026-11-18 (the fixture's clock).

const OLD = "2026-11-02";
const OTHER = "2026-11-03"; // a day the logs show another login on
const TODAY = "2026-11-18";
const CODEX = { kind: "personal", plan: "plus" } as const;
const ORGANISATION = "org-current";

const history = () => [
  rec(0, { date: OLD, agent: "claude" }),
  rec(1, { date: OLD, agent: "codex" }),
  rec(2, { date: OTHER, agent: "claude" }),
  rec(3, { date: TODAY, agent: "codex" }),
];

let home: string;
let srv: TestServer;
let fetchSpy: MockInstance<typeof fetch>;
beforeEach(async () => {
  home = makeConfigHome();
  srv = await startServer(INVITE);
  fetchSpy = vi.spyOn(globalThis, "fetch");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await srv.close();
  removeConfigHome(home);
});

/** A machine logged in to Acme with Claude and to a personal ChatGPT, whose logs show another login on `OTHER`. */
const deps = (over: DepsOverride = {}) =>
  baseDeps(srv.url, {
    collect: vi.fn(async () => history()),
    accounts: () => ({ claude: ACME, codex: CODEX }),
    claudeOrganisationId: () => ORGANISATION,
    collectActivity: vi.fn(async () => reading([], [OTHER])),
    ...over,
  });
const uploads = () => fetchSpy.mock.calls.filter(([url]) => String(url).endsWith("/api/usage")).length;
const lines = (d: ReturnType<typeof deps>) => d.log.mock.calls.map(([line]) => String(line));
const LABELLED = { [`${OLD} claude`]: "team", [`${OLD} codex`]: null, [`${OTHER} claude`]: null, [`${TODAY} codex`]: "personal" };
const NOT_LABELLED = { ...LABELLED, [`${OLD} claude`]: null };
const AUTO_LINE = "Labels Claude history as Team · Acme · Premium.";
const HOME = { kind: "personal", plan: "max_5x" } as const;

test("the first sync labels every old Claude day with the current login, leaves the day of another login and the Codex history, and never runs again", async () => {
  const d = deps();
  await sync({ deps: d });
  expect(labelsOn(srv.db)).toEqual(LABELLED);
  expect(uploads()).toBe(2); // the plain pass, then the history pass
  expect(d.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: ORGANISATION, modifiedSince: undefined }));
  expect(lines(d)).toContain(AUTO_LINE);
  expect(saved().claudeHistoryLabelled).toBe(true);

  const next = deps();
  await sync({ deps: next });
  expect(uploads()).toBe(3);
  expect(next.collect).toHaveBeenCalledTimes(1);
  expect(next.collect).toHaveBeenCalledWith("2026-11-16");
  expect(next.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: undefined, modifiedSince: new Date(2026, 10, 15).getTime() }));
  expect(lines(next)).not.toContain(AUTO_LINE);
});

test("a config that synced before the update is labelled once, at its next sync", async () => {
  await sync({ deps: deps({ claudeOrganisationId: () => undefined }) });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled, saved().lastSuccessfulSync]).toEqual([NOT_LABELLED, undefined, TODAY]);
  const second = deps();
  await sync({ deps: second });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled]).toEqual([LABELLED, true]);
  // The days of another login are asked of every log, not only of those changed inside a plain sync's window.
  expect(second.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: ORGANISATION, modifiedSince: undefined }));
  const third = deps();
  await sync({ deps: third });
  expect(third.collect).toHaveBeenCalledTimes(1);
});

test("the days of another login come from the session logs: a day with a log of another organisation stays unlabelled", async () => {
  const dir = makeProjectsDir();
  try {
    writeLog(dir, "sess-acme", [owner("sess-acme", SECRETS.acme), said("sess-acme", "uuid-a", at(2, 9))]);
    writeLog(dir, "sess-globex", [owner("sess-globex", SECRETS.globex), said("sess-globex", "uuid-g", at(3, 9))]);
    const fromLogs: DepsOverride["collectActivity"] = (asked) => collectActivity({ ...asked, projectsDir: dir, logins: LOGINS, createdAt });
    await sync({ deps: deps({ claudeOrganisationId: () => SECRETS.acme, collectActivity: fromLogs }) });
    expect(labelsOn(srv.db)).toEqual(LABELLED);
    const sent = fetchSpy.mock.calls.map(([, init]) => String(init?.body)).join("\n");
    expect(sent).not.toContain(SECRETS.acme);
    expect(sent).not.toContain(SECRETS.globex);
  } finally {
    removeProjectsDir(dir);
  }
});

test("a label already on the server is never replaced", async () => {
  await sync({ labelHistory: true, deps: deps({ accounts: () => ({ claude: HOME, codex: null }) }) });
  expect(labelsOn(srv.db)[`${OLD} claude`]).toBe("personal");
  updateConfigFile({ historyLabelled: undefined, lastSuccessfulSync: undefined });
  await sync({ deps: deps({ collectActivity: async () => reading([], []) }) });
  expect(saved().claudeHistoryLabelled).toBe(true);
  expect(labelsOn(srv.db)).toMatchObject({ [`${OLD} claude`]: "personal", [`${OTHER} claude`]: "personal" });
  expect(srv.db.prepare("select distinct account_plan from usage where agent = 'claude'").pluck().all()).toEqual(["max_5x"]);
});

test("when the logs cannot be read nothing is labelled by itself, and the next sync tries again", async () => {
  const failing = deps({ collectActivity: async () => { throw new Error("no"); } });
  expect(await sync({ deps: failing })).toMatchObject({ stored: 4 });
  expect([labelsOn(srv.db), uploads(), saved().claudeHistoryLabelled]).toEqual([NOT_LABELLED, 1, undefined]);
  await sync({ deps: deps() });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled]).toEqual([LABELLED, true]);
});

test.each([
  ["no organisation", { claudeOrganisationId: () => undefined }],
  ["no Claude login", { accounts: () => ({ claude: null, codex: CODEX }) }],
] as [string, DepsOverride][])("with %s nothing is labelled by itself, and the logs are not read whole for it at every sync", async (_name, over) => {
  await sync({ deps: deps(over) });
  expect([labelsOn(srv.db)[`${OLD} claude`], uploads(), saved().claudeHistoryLabelled]).toEqual([null, 1, undefined]);
  const next = deps(over);
  await sync({ deps: next });
  expect(next.collect).toHaveBeenCalledTimes(1);
  expect(next.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: undefined, modifiedSince: new Date(2026, 10, 15).getTime() }));
});

test("under a personal login nothing is labelled by itself and nothing is said; the first sync under a company login labels then", async () => {
  const personal = deps({ accounts: () => ({ claude: HOME, codex: CODEX }), claudeOrganisationId: () => "org-of-the-personal-login" });
  await sync({ deps: personal });
  expect([labelsOn(srv.db), uploads(), saved().claudeHistoryLabelled, saved().historyLabelled]).toEqual([NOT_LABELLED, 1, undefined, undefined]);
  expect(personal.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: undefined }));
  expect(lines(personal).filter((line) => /label/i.test(line))).toEqual([]);
  // The day's own records carry the personal login, as in any plain sync; no older day does.
  expect(srv.db.prepare("select count(*) from usage where account_kind = 'personal' and agent = 'claude'").pluck().get()).toBe(0);

  const company = deps();
  await sync({ deps: company });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled]).toEqual([LABELLED, true]);
  expect(company.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: ORGANISATION, modifiedSince: undefined }));
  expect(lines(company)).toContain(AUTO_LINE);
});

test("the sync says how many days it labels on what the logs show and how many are older than the logs, in a dry run too", async () => {
  const COVERED = "2026-11-10";
  const over: DepsOverride = {
    collect: vi.fn(async () => [...history(), rec(4, { date: COVERED, agent: "claude" }), rec(5, { date: "2026-11-11", agent: "claude" })]),
    collectActivity: vi.fn(async () => reading([], [OTHER], OTHER)),
  };
  const SAID = [
    AUTO_LINE,
    "2 days are covered by the session logs, which show no other login on them.",
    "1 day is older than the session logs, so its label could not be checked.",
    "1 day stays unlabelled: the session logs show another login on it.",
  ];
  const dry = deps(over);
  await sync({ dryRun: true, deps: dry });
  expect(lines(dry).slice(0, 4)).toEqual(SAID);
  const real = deps(over);
  await sync({ deps: real });
  expect(lines(real).slice(0, 4)).toEqual(SAID);
  expect(labelsOn(srv.db)).toMatchObject({ [`${OLD} claude`]: "team", [`${COVERED} claude`]: "team", [`${OTHER} claude`]: null });
});

test("--label-history is recorded as itself, and no sync labels Claude history by itself after it", async () => {
  await sync({ labelHistory: true, deps: deps() });
  expect([saved().historyLabelled, saved().claudeHistoryLabelled]).toEqual([true, undefined]);
  const next = deps();
  await sync({ deps: next });
  expect(next.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: undefined }));
  expect(lines(next)).not.toContain(AUTO_LINE);
});

test("a sync that does not wait for the server leaves the history to the next one that does", async () => {
  const impatient = deps();
  await sync({ patient: false, deps: impatient });
  expect([labelsOn(srv.db), uploads(), saved().claudeHistoryLabelled]).toEqual([NOT_LABELLED, 1, undefined]);
  await sync({ quiet: true, deps: deps() }); // as the detached sync of a session start runs
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled]).toEqual([LABELLED, true]);
});

test("--dry-run on a first sync says that the history would be labelled and how many days would not, and changes nothing", async () => {
  const d = deps();
  await sync({ dryRun: true, deps: d });
  expect(lines(d)).toContain(AUTO_LINE);
  const body = JSON.parse(lines(d).find((line) => line.startsWith("{"))!);
  expect(body.records.map((r: { account?: { kind: string } }) => r.account?.kind)).toEqual(["team", undefined, undefined, "personal"]);
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(() => saved()).toThrow();
});

test("--label-history still labels every Claude and Codex day, whatever the logs show", async () => {
  const d = deps();
  await sync({ labelHistory: true, deps: d });
  expect(labelsOn(srv.db)).toEqual({ [`${OLD} claude`]: "team", [`${OLD} codex`]: "personal", [`${OTHER} claude`]: "team", [`${TODAY} codex`]: "personal" });
  expect(d.collectActivity).toHaveBeenCalledWith(expect.objectContaining({ daysNotOf: undefined }));
  expect(lines(d)).not.toContain(AUTO_LINE);
});

test("a machine that registers again after the server lost its rows labels its history again", async () => {
  await sync({ deps: deps() });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled, saved().workCountsBackfilled]).toEqual([LABELLED, true, true]);
  srv.db.exec("delete from usage"); // the operator removed the machine: its rows are gone and its token is refused
  updateConfigFile({ token: "0".repeat(64) });

  await sync({ deps: deps() }); // registers again and resends the history, still without labels
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled]).toEqual([NOT_LABELLED, undefined]);
  expect([saved().workCountsBackfilled, saved().logsReadAt]).toEqual([undefined, undefined]);
  await sync({ deps: deps() });
  expect([labelsOn(srv.db), saved().claudeHistoryLabelled, saved().workCountsBackfilled]).toEqual([LABELLED, true, true]);
});
