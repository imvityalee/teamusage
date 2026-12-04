import { expect, test, vi } from "vitest";
import { nothingLeftOut } from "./activity/left-out.js";
import type { AutomaticLabels } from "./history-pass.js";
import { leftOutOfWorkCounts, logHistoryLabels, printDryRun } from "./sync-report.js";
import { ACME } from "./sync.work.fixture.js";
import type { UploadPlan } from "./upload-plan.js";
import { clientVersion } from "./version.js";

// The lines a sync prints about its history pass and its work counts, word for word.

const LOGINS = { claude: ACME, codex: null };
const plan = (over: Partial<UploadPlan> = {}): UploadPlan => ({
  passes: [[]], activity: [], logsState: {}, summary: { days: 0, agents: ["claude"], records: 0, outOfWindow: 0 }, ...over,
});
const automatic = (counts: AutomaticLabels) => {
  const log = vi.fn<(line: string) => void>();
  logHistoryLabels(log, plan({ history: { automatic: true, ...counts } }), LOGINS);
  return log.mock.calls.map(([line]) => line);
};

test("the sync's own pass says what it labels, and each count that is not 0 in a line of its own, with its plural", () => {
  expect(automatic({ coveredDays: 12, olderDays: 40, unlabelledDays: 3 })).toEqual([
    "Labels Claude history as Team · Acme · Premium.",
    "12 days are covered by the session logs, which show no other login on them.",
    "40 days are older than the session logs, so their label could not be checked.",
    "3 days stay unlabelled: the session logs show another login on them.",
  ]);
});

test("one day is one day", () => {
  expect(automatic({ coveredDays: 1, olderDays: 1, unlabelledDays: 1 })).toEqual([
    "Labels Claude history as Team · Acme · Premium.",
    "1 day is covered by the session logs, which show no other login on it.",
    "1 day is older than the session logs, so its label could not be checked.",
    "1 day stays unlabelled: the session logs show another login on it.",
  ]);
});

test.each<[string, AutomaticLabels, string]>([
  ["covered", { coveredDays: 0, olderDays: 2, unlabelledDays: 2 }, "covered"],
  ["older", { coveredDays: 2, olderDays: 0, unlabelledDays: 2 }, "older"],
  ["unlabelled", { coveredDays: 2, olderDays: 2, unlabelledDays: 0 }, "unlabelled"],
])("no %s day, no line about it", (_name, counts, word) => {
  const lines = automatic(counts);
  expect(lines).toHaveLength(3);
  expect(lines.join("\n")).not.toContain(word);
});

test("--label-history says an agent a line, as before", () => {
  const log = vi.fn<(line: string) => void>();
  logHistoryLabels(log, plan({ history: { automatic: false }, summary: { days: 0, agents: ["claude", "codex"], records: 0, outOfWindow: 0 } }), LOGINS);
  expect(log.mock.calls).toEqual([["Labels all Claude history as Team · Acme · Premium."], ["Codex history: no login found, left as it is."]]);
});

test("what the reader left out is told in words, each reason with a count of its own, and not at all when it left nothing out", () => {
  expect(leftOutOfWorkCounts(nothingLeftOut())).toBeUndefined();
  expect(leftOutOfWorkCounts({ filesWithoutOwner: 3, filesWithoutCreationTime: 4, entriesOlderThanFile: 12, entriesBeforeOwner: 5, linesTooLong: 6 })).toBe(
    "Not counted, by reason: files without an owner entry 3, files without a creation time 4, entries older than their file 12, entries before the owner entry 5, lines too long 6.",
  );
  expect(leftOutOfWorkCounts({ ...nothingLeftOut(), linesTooLong: 1 })).toBe(
    "Not counted, by reason: files without an owner entry 0, files without a creation time 0, entries older than their file 0, entries before the owner entry 0, lines too long 1.",
  );
});

test("a dry run prints the tally only when something was left out, and the client's name with its version in brackets", () => {
  const printed = (leftOut: UploadPlan["leftOut"]) => {
    const log = vi.fn<(line: string) => void>();
    printDryRun(log, plan({ leftOut }), { name: "Ann", email: "ann@example.com", machineId: "m", machineLabel: "laptop" });
    return log.mock.calls.map(([line]) => line);
  };
  expect(printed({ ...nothingLeftOut(), filesWithoutOwner: 2 }).filter((line) => line.startsWith("Not counted"))).toHaveLength(1);
  const nothing = printed(nothingLeftOut());
  expect(nothing.filter((line) => line.startsWith("Not counted"))).toEqual([]);
  expect(nothing).toContain(`Each request names this client and its version (teamusage/${clientVersion()}).`);
  expect(printed(undefined).join("\n")).not.toContain("Not counted");
});
