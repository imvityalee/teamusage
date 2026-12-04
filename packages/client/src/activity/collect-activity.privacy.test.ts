import { afterEach, beforeEach, expect, test } from "vitest";
import { ACME, at, createdAt, day, edited, GLOBEX, LOGINS, makeProjectsDir, NOW, owner, ranShell, removeProjectsDir, said, SECRETS, writeLog } from "./activity.fixture.js";
import { collectActivity } from "./collect-activity.js";
import { privateStrings, SESSIONS, writeEverything as writeEverythingIn } from "./privacy.fixture.js";

// Nothing that says what a person worked on, or who they are, is in what the reader returns.

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

const writeEverything = () => writeEverythingIn(dir);
const collect = () => collectActivity({ projectsDir: dir, logins: LOGINS, now: NOW, createdAt });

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
  const secrets = privateStrings(dir);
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
