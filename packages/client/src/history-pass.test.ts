import { expect, test } from "vitest";
import { automaticLabels } from "./history-pass.js";
import { rec } from "./sync.fixture.js";
import { ACME } from "./sync.work.fixture.js";

// What the pass a sync runs by itself did with the Claude days, as the three counts the sync prints.

const claude = (date: string, labelled: boolean, model = "m") => rec(0, { date, agent: "claude", model, ...(labelled ? { account: ACME } : {}) });
const RECORDS = [
  claude("2026-10-01", true),
  claude("2026-10-02", true),
  claude("2026-11-03", true), // the logs' oldest day
  claude("2026-11-03", true, "another-model"),
  claude("2026-11-04", false),
  claude("2026-11-05", true),
  rec(1, { date: "2026-09-01", agent: "codex", account: { kind: "personal" } }),
  rec(3, { date: "2026-11-06", agent: "codex" }),
];

test("a labelled Claude day counts once: covered from the logs' oldest day on, older before it; the unlabelled apart; no Codex day", () => {
  expect(automaticLabels(RECORDS, "2026-11-03")).toEqual({ coveredDays: 2, olderDays: 2, unlabelledDays: 1 });
});

test("when the logs name no day, every labelled day is older than them", () => {
  expect(automaticLabels(RECORDS, undefined)).toEqual({ coveredDays: 0, olderDays: 4, unlabelledDays: 1 });
});
