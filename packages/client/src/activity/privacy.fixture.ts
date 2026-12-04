// Test helper only (not part of the CLI bundle): the logs the privacy tests read, and every string of them that must
// stay on the machine.
import {
  answered, at, bySubagent, compacted, continuedIn, copiedInto, created, createdOn, edited, notebookEdited, owner, ranShell, refused, said, SECRETS,
  writeLog, writeSubagentLog,
} from "./activity.fixture.js";

export const SESSIONS = { first: "sess-aardvark-7c1d", next: "sess-bandicoot-2e9f", other: "sess-capybara-5a3b", home: "sess-dormouse-8d4c" };

/** Every prompt, path, branch, command, code, e-mail and id of the logs `writeEverything` writes under `dir`. */
export const privateStrings = (dir: string): string[] => [
  ...Object.values(SECRETS), ...Object.values(SESSIONS), dir, "uuid-", "toolu_", "walrus", "git commit", "cell-7", "python",
];

/** Logs with every kind of entry the fixtures can write: two companies, a personal login, a sub-agent, a continuation. */
export function writeEverything(dir: string): void {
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
