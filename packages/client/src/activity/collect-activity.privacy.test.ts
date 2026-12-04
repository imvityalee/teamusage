import { afterEach, beforeEach, expect, test } from "vitest";
import {
  ACME, answered, at, bySubagent, compacted, continuedIn, copiedInto, created, createdAt, createdOn, day, edited, GLOBEX, LOGINS, makeProjectsDir,
  notebookEdited, NOW, owner, ranShell, refused, removeProjectsDir, said, SECRETS, writeLog, writeSubagentLog,
} from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";

// Nothing that says what a person worked on, or who they are, is in what the reader returns.

const SESSIONS = { first: "sess-aardvark-7c1d", next: "sess-bandicoot-2e9f", other: "sess-capybara-5a3b", home: "sess-dormouse-8d4c" };

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

const collect = () => collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt });

/** Logs with every kind of entry the fixtures can write: two companies, a personal login, a sub-agent, a continuation. */
function writeEverything(): void {
  const { first, next, other, home } = SESSIONS;
  const start = [said(first, "uuid-m1", at(10, 9)), edited(first, "uuid-e1", at(10, 9, 5), ["+" + SECRETS.code, "-" + SECRETS.code])];
  writeLog(dir, first, [
    owner(first, SECRETS.acme),
    ...start,
    created(first, "uuid-e2", at(10, 9, 6), `${SECRETS.code}\n${SECRETS.code}`),
    refused(first, "uuid-e3", at(10, 9, 7)),
    notebookEdited(first, "uuid-e6", at(10, 9, 7)),
    answered(first, "uuid-a1", at(10, 9, 7)),
    ...ranShell(first, "uuid-sh1", at(10, 9, 8)),
    ...compacted(first, "uuid-c1", at(10, 10)),
    continuedIn(first, next, at(10, 11)),
  ]);
  writeSubagentLog(dir, first, "one", [bySubagent(said(first, "uuid-sub-m", at(10, 9, 9))), bySubagent(edited(first, "uuid-sub-e", at(10, 9, 9), ["+x"]))]);
  createdOn(writeLog(dir, next, [owner(next, SECRETS.acme), ...copiedInto(next, start), said(next, "uuid-m2", at(11, 9))]), at(10, 11));
  writeLog(dir, other, [owner(other, SECRETS.globex), said(other, "uuid-m3", at(10, 9)), edited(other, "uuid-e4", at(10, 9), ["+x"])]);
  writeLog(dir, home, [owner(home, SECRETS.home), said(home, "uuid-m4", at(10, 9)), edited(home, "uuid-e5", at(10, 9), ["+x"])]);
}

test("the records hold a date, an agent, an account label and five numbers, and nothing else", async () => {
  writeEverything();
  const { records, files } = await collect();
  expect(records).toEqual([
    { date: day(10), agent: "claude", account: GLOBEX, sessions: 1, edits: 1, linesAdded: 1, linesAddedExisting: 1, linesRemoved: 0 },
    { date: day(10), agent: "claude", account: ACME, sessions: 1, edits: 4, linesAdded: 4, linesAddedExisting: 2, linesRemoved: 1 },
    { date: day(11), agent: "claude", account: ACME, sessions: 1, edits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 },
  ]);
  expect(files).toEqual({ read: 4, skipped: 1, unrecognised: 0 });
});

test("no prompt, path, branch, command, code, e-mail or id of the fixtures is in what the reader returns", async () => {
  writeEverything();
  const returned = JSON.stringify(await collect());
  const secrets = [...Object.values(SECRETS), ...Object.values(SESSIONS), dir, "uuid-", "toolu_", "walrus", "git commit", "cell-7", "python"];
  expect(secrets.length).toBeGreaterThan(20);
  for (const secret of secrets) expect(returned).not.toContain(secret);
  expect(returned).toContain("Acme"); // the search does find what is there
});

test("a log full of shell commands that commit changes no number", async () => {
  const s = SESSIONS.first;
  const work = [owner(s, SECRETS.acme), said(s, "uuid-m1", at(10, 9)), edited(s, "uuid-e1", at(10, 9), ["+a"])];
  writeLog(dir, s, work);
  const without = await collect();
  writeLog(dir, s, [...work, ...ranShell(s, "uuid-sh1", at(10, 10)), ...ranShell(s, "uuid-sh2", at(10, 11)), ...ranShell(s, "uuid-sh3", at(12, 9))]);
  expect(await collect()).toEqual(without);
  expect(without.records).toEqual([{ date: day(10), agent: "claude", account: ACME, sessions: 1, edits: 1, linesAdded: 1, linesAddedExisting: 1, linesRemoved: 0 }]);
});
