import { describe, expect, test } from "vitest";
import { instantOf, timeOfLine } from "./entry-time.js";

// Which values are a moment beyond doubt, and where in a line the entry's own time is found.

const MOMENT = Date.UTC(2026, 10, 10, 3, 0, 1, 250);

describe("a time is taken only when it names one moment whatever the machine's zone", () => {
  test.each([
    ["as Claude Code writes it: three fraction digits and Z", "2026-11-10T03:00:01.250Z", MOMENT],
    ["without a fraction", "2026-11-10T03:00:01Z", MOMENT - 250],
    ["with one fraction digit", "2026-11-10T03:00:01.2Z", MOMENT - 50],
    ["with six fraction digits", "2026-11-10T03:00:01.250999Z", MOMENT],
    ["with an offset ahead of UTC", "2026-11-10T09:00:01.250+06:00", MOMENT],
    ["with an offset behind UTC", "2026-11-09T19:00:01.250-08:00", MOMENT],
  ])("accepted %s", (_name, value, time) => expect(instantOf(value)).toBe(time));

  test.each([
    ["a time without a zone (the machine's zone would decide)", "2026-11-10T03:00:01.250"],
    ["a date alone", "2026-11-10"],
    ["a date and a time with a space between", "2026-11-10 03:00:01Z"],
    ["a time without seconds", "2026-11-10T03:00Z"],
    ["an offset without a colon", "2026-11-10T09:00:01+0600"],
    ["a small z", "2026-11-10T03:00:01.250z"],
    ["a month that is not one", "2026-13-10T03:00:01.250Z"],
    ["a date in words", "Nov 10, 2026 03:00:01 UTC"],
    ["digits in a text", "1794279601250"],
    ["a number (seconds or milliseconds)", 1794279601250],
    ["a number of seconds", 1794279601],
    ["an empty text", ""],
    ["nothing", undefined],
    ["null", null],
    ["an object", { $date: "2026-11-10T03:00:01.250Z" }],
  ])("refused %s", (_name, value) => expect(instantOf(value)).toBeNaN());
});

describe("the time of a line is the entry's own, wherever the field is", () => {
  const T = "2026-11-10T03:00:01.250Z";
  const line = (entry: Record<string, unknown>) => JSON.stringify(entry);

  test("right after the entry's id, as on a message", () => expect(timeOfLine(line({ type: "user", uuid: "u1", timestamp: T, message: {} }))).toBe(MOMENT));
  test("with other fields between the id and the time", () =>
    expect(timeOfLine(line({ type: "system", uuid: "u1", level: "info", content: "x", timestamp: T }))).toBe(MOMENT));
  test("before the id", () => expect(timeOfLine(line({ type: "system", timestamp: T, uuid: "u1" }))).toBe(MOMENT));
  test("on an entry without an id", () => expect(timeOfLine(line({ type: "queue-operation", operation: "enqueue", timestamp: T, sessionId: "s" }))).toBe(MOMENT));
  test("a time inside the entry is not the entry's", () => {
    expect(timeOfLine(line({ type: "snapshot", snapshot: { timestamp: T } }))).toBeNaN();
    expect(timeOfLine(line({ type: "snapshot", snapshot: { timestamp: "2026-11-12T03:00:00.000Z" }, timestamp: T }))).toBe(MOMENT);
  });
  test("a time quoted in a text is not the entry's", () =>
    expect(timeOfLine(line({ type: "user", message: { content: `"uuid":"u9","timestamp":"${T}"` } }))).toBeNaN());
  test.each([
    ["no time", line({ type: "summary", leafUuid: "u1" })],
    ["a time of a refused shape", line({ type: "user", uuid: "u1", timestamp: "2026-11-10T03:00:01" })],
    ["a time that is a number", line({ type: "user", uuid: "u1", timestamp: 1794279601250 })],
    ["a broken line", '{"type":"user","uuid":"u1","timestamp":"2026-11-10T03:00:01.250Z"'.slice(0, 40)],
    ["a line that is a list", line([{ timestamp: T }] as unknown as Record<string, unknown>)],
  ])("a line with %s has none", (_name, text) => expect(timeOfLine(text)).toBeNaN());
});
