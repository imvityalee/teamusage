import type { ActivityRecord } from "@teamusage/shared";
import { expect, test } from "vitest";
import { many } from "./sync.fixture.js";
import { uploadBodies, uploadBody } from "./upload-body.js";

const work = (date: string, org = "Acme"): ActivityRecord => ({
  date, agent: "claude", account: { kind: "team", org }, sessions: 1, edits: 2, linesAdded: 3, linesAddedExisting: 1, linesRemoved: 4,
});

test("a body without work counts is the records alone, as an older client sends it", () => {
  const records = many(2);
  expect(uploadBody(records)).toEqual({ records });
  expect(uploadBody(records, [])).toEqual({ records });
  expect(Object.keys(uploadBody(records, [work("2026-11-10")]))).toEqual(["records", "activity"]);
});

test("each pass is cut into requests of at most `size` records, in order, and the work counts go with the first", () => {
  const [first, second] = [many(5), many(3)];
  const activity = [work("2026-11-10")];
  expect(uploadBodies([first, second], activity, 2)).toEqual([
    { records: first.slice(0, 2), activity },
    { records: first.slice(2, 4) },
    { records: first.slice(4) },
    { records: second.slice(0, 2) },
    { records: second.slice(2) },
  ]);
});

test("the work counts of one day are never split over two requests: the server replaces a day with what one request holds", () => {
  const activity = [work("2026-11-10", "A"), work("2026-11-10", "B"), work("2026-11-11", "A"), work("2026-11-11", "B"), work("2026-11-12", "A")];
  const bodies = uploadBodies([many(1)], activity, 3);
  expect(bodies.map((b) => b.activity?.map((a) => `${a.date} ${a.account.org}`))).toEqual([
    ["2026-11-10 A", "2026-11-10 B"],
    ["2026-11-11 A", "2026-11-11 B", "2026-11-12 A"],
  ]);
  expect(bodies.map((b) => b.records.length)).toEqual([1, 0]);
});

test("work counts without any usage record still make a request, and nothing at all makes none", () => {
  expect(uploadBodies([[]], [work("2026-11-10")], 2)).toEqual([{ records: [], activity: [work("2026-11-10")] }]);
  expect(uploadBodies([[], []], [], 2)).toEqual([]);
});
