import { describe, expect, test } from "vitest";
import { validateActivity, type ActivityRecord } from "./activity.js";
import { addDays } from "./dates.js";
import { MAX_ACTIVITY_BATCH, MAX_DAY_ACCOUNTS, MAX_DAY_EDITS, MAX_DAY_LINES, MAX_DAY_SESSIONS } from "./limits.js";

const NOW = new Date("2026-11-25T10:30:00.000Z");
const good: ActivityRecord = {
  date: "2026-11-18",
  agent: "claude",
  account: { kind: "team", org: "Acme", plan: "team_premium" },
  sessions: 3,
  edits: 41,
  linesAdded: 520,
  linesAddedExisting: 130,
  linesRemoved: 87,
};
const check = (record: unknown) => validateActivity([record], NOW);
const ok = (record: unknown) => expect(check(record)).toEqual({ ok: true, records: [record] });
const refused = (record: unknown, error: string) => expect(check(record)).toEqual({ ok: false, error: `activity[0]: ${error}` });

test("a day's work counts for a company account are accepted as they are", () => ok(good));
test("an enterprise account, and one without a plan or an organisation name, are accepted", () => {
  ok({ ...good, account: { kind: "enterprise", org: "Globex", plan: "enterprise" } });
  ok({ ...good, account: { kind: "team" } });
});
test("a day with no session and no edit is accepted", () => ok({ ...good, sessions: 0, edits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 }));

describe("only the eight fields", () => {
  test.each(["sessionId", "organizationUuid", "cwd", "prompts"])("a record with the field %s is refused", (field) =>
    refused({ ...good, [field]: "x" }, "unknown field"));
  test.each(["id", "email", "accountUuid"])("an account with the field %s is refused", (field) =>
    refused({ ...good, account: { ...good.account, [field]: "x" } }, "unknown account field"));
  test.each(["date", "agent", "account", "sessions", "edits", "linesAdded", "linesAddedExisting", "linesRemoved"])("a record without %s is refused", (field) => {
    const { [field as keyof ActivityRecord]: _dropped, ...rest } = good;
    expect(check(rest).ok).toBe(false);
  });
});

describe("company accounts only", () => {
  test.each(["personal", "api"])("a %s account is refused", (kind) =>
    refused({ ...good, account: { kind } }, "work counts are for team and enterprise accounts only"));
  test("an account that is not an account is refused", () => {
    refused({ ...good, account: "team" }, "invalid account");
    refused({ ...good, account: { kind: "team", plan: "plus" } }, "invalid account plan");
    refused({ ...good, account: { kind: "company" } }, "invalid account kind");
  });
  test("an agent whose records carry no login is refused", () =>
    refused({ ...good, agent: "gemini" }, "account on an unlabelled agent's record"));
});

describe("the limits", () => {
  test("are the agreed values, each its own", () =>
    expect([MAX_DAY_SESSIONS, MAX_DAY_EDITS, MAX_DAY_LINES, MAX_ACTIVITY_BATCH]).toEqual([10_000, 1_000_000, 100_000_000, 2000]));
  test.each([
    ["sessions", MAX_DAY_SESSIONS],
    ["edits", MAX_DAY_EDITS],
    ["linesAdded", MAX_DAY_LINES],
    ["linesRemoved", MAX_DAY_LINES],
  ])("%s: a whole number from 0 to its own limit", (field, limit) => {
    ok({ ...good, [field]: limit });
    for (const bad of [limit + 1, -1, 1.5, NaN, Infinity, "7", null]) {
      refused({ ...good, [field]: bad }, "counts must be non-negative integers within the upload limits");
    }
  });
  test("linesAddedExisting: a whole number from 0 to the lines limit", () => {
    ok({ ...good, linesAdded: MAX_DAY_LINES, linesAddedExisting: MAX_DAY_LINES });
    ok({ ...good, linesAddedExisting: 0 });
    for (const bad of [MAX_DAY_LINES + 1, -1, 1.5, NaN, Infinity, "7", null]) {
      refused({ ...good, linesAdded: MAX_DAY_LINES, linesAddedExisting: bad }, "counts must be non-negative integers within the upload limits");
    }
  });
  test("linesAddedExisting is a part of linesAdded: as many at most", () => {
    ok({ ...good, linesAdded: 520, linesAddedExisting: 520 });
    refused({ ...good, linesAdded: 520, linesAddedExisting: 521 }, "linesAddedExisting cannot be above linesAdded");
    refused({ ...good, linesAdded: 0, linesAddedExisting: 1 }, "linesAddedExisting cannot be above linesAdded");
  });
});

describe("the date", () => {
  test.each(["18/11/2026", "2026-02-31", 20261118, ""])("%s is not a date", (date) => refused({ ...good, date }, "invalid date"));
  test.each(["2023-12-31", "2026-11-27"])("%s is outside the accepted days", (date) =>
    refused({ ...good, date }, "date must be from 2024-01-01 to tomorrow"));
  test("tomorrow is accepted, so a machine ahead of UTC can send its today", () => ok({ ...good, date: "2026-11-26" }));
});

describe("the list", () => {
  test.each([null, [good], "x", 7])("a record that is %j is refused", (record) => refused(record, "not an object"));
  test.each([undefined, null, { records: [] }, "[]"])("a list that is %j is refused", (list) =>
    expect(validateActivity(list, NOW)).toEqual({ ok: false, error: "activity must be an array" }));
  test("an empty list is accepted", () => expect(validateActivity([], NOW)).toEqual({ ok: true, records: [] }));
  test("at most MAX_ACTIVITY_BATCH records", () => {
    // Two accounts a day: a day holds at most MAX_DAY_ACCOUNTS.
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...good, date: addDays("2024-01-01", i >> 1), account: { kind: "team", org: `Org ${i % 2}` } }));
    expect(validateActivity(many(MAX_ACTIVITY_BATCH), NOW).ok).toBe(true);
    expect(validateActivity(many(MAX_ACTIVITY_BATCH + 1), NOW)).toEqual({ ok: false, error: "at most 2000 activity records" });
  });
  test("the same day, agent and account twice is refused: a day's rows are replaced, not added up", () => {
    const other = { ...good, account: { kind: "team", org: "Other" } };
    const noPlan = { ...good, account: { kind: good.account.kind, org: good.account.org } };
    expect(validateActivity([good, other, noPlan, { ...good, date: "2026-11-24" }, { ...good, agent: "codex", account: { kind: "team" } }], NOW).ok).toBe(true);
    expect(validateActivity([good, other, { ...good, sessions: 9 }], NOW)).toEqual({ ok: false, error: "activity[2]: the same day and account twice" });
  });
  test("an empty organisation name is the same account as none: beside it, a record without one is the day and account twice", () => {
    const empty = { ...good, account: { kind: "team", org: "" } };
    const none = { ...good, account: { kind: "team" } };
    expect(validateActivity([empty, none], NOW)).toEqual({ ok: false, error: "activity[1]: the same day and account twice" });
    expect(validateActivity([none, empty], NOW)).toEqual({ ok: false, error: "activity[1]: the same day and account twice" });
    expect(validateActivity([empty, { ...none, date: "2026-11-24" }], NOW).ok).toBe(true);
  });
  test("at most MAX_DAY_ACCOUNTS accounts for one day and agent, each day and agent counted by itself", () => {
    const accounts = (n: number, over: object = {}) => Array.from({ length: n }, (_, i) => ({ ...good, account: { kind: "team", org: `Org ${i}` }, ...over }));
    expect(MAX_DAY_ACCOUNTS).toBe(8);
    expect(validateActivity(accounts(8), NOW).ok).toBe(true);
    expect(validateActivity(accounts(9), NOW)).toEqual({ ok: false, error: "activity[8]: more than 8 accounts for one day and agent" });
    expect(validateActivity([...accounts(8), ...accounts(8, { date: "2026-11-24" })], NOW).ok).toBe(true);
    const codex = [{ kind: "team" }, { kind: "enterprise" }, { kind: "team", plan: "business" }].map((account) => ({ ...good, agent: "codex", account }));
    expect(validateActivity([...accounts(8), ...codex], NOW).ok).toBe(true);
  });
  test("the error names the record that is wrong", () =>
    expect(validateActivity([good, { ...good, date: "2026-11-17" }, { ...good, edits: -1 }], NOW)).toMatchObject({ error: expect.stringMatching(/^activity\[2\]: /) }));
  test("input that throws when read is refused, not thrown", () => {
    const hostile = new Proxy([], { get: () => { throw new Error("boom"); } });
    expect(validateActivity(hostile, NOW)).toEqual({ ok: false, error: "malformed activity" });
  });
});
