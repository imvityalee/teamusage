import { parseLine } from "./log-lines.js";

/**
 * A date and a time of day to the second, with or without a fraction, then `Z` or an offset from UTC: the one way of
 * writing a time that names the same moment on every machine. Claude Code writes three fraction digits and `Z`; no
 * other shape was seen in a real log.
 */
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?(Z|[+-]\d\d:\d\d)$/;

/**
 * An entry's time in epoch milliseconds; NaN when the value does not name one moment beyond doubt. Refused: a time
 * without a zone and a date alone (the machine's zone would decide the moment), a number and digits in a text (seconds
 * or milliseconds), and any other text, which `Date.parse` would read in a way of its own.
 */
export function instantOf(value: unknown): number {
  return typeof value === "string" && INSTANT.test(value) ? Date.parse(value) : NaN;
}

/** The time as Claude Code writes it on a message, an answer and a tool's result: right after the entry's id. */
const AFTER_ID = /"uuid":"[^"]{1,64}","timestamp":"([^"]{1,40})"/;
const TIME_FIELD = '"timestamp":';

/**
 * The time of the entry a log's line holds; NaN when it has none of an accepted shape. Most lines have it right after
 * the id, and those are not parsed. An entry that has it elsewhere, or has no id, is parsed for its own `timestamp`: a
 * time inside one of its fields is another thing's.
 */
export function timeOfLine(line: string): number {
  const afterId = AFTER_ID.exec(line);
  if (afterId) return instantOf(afterId[1]);
  if (!line.includes(TIME_FIELD)) return NaN;
  const entry = parseLine(line);
  return typeof entry === "object" && entry !== null ? instantOf((entry as { timestamp?: unknown }).timestamp) : NaN;
}
