import type { SessionReading } from "./session-reader.js";

/**
 * The local days on which a session log was written under another login than the organisation `organisationId`:
 * every day of each log whose owner entries name another organisation, or a login without one. A log that names both
 * is taken whole, and so is a log older than its file (restored, or copied from another machine): the days are of
 * every entry with a time, whatever the file's creation time says. That names a day too many rather than one too few,
 * and a named day is only left without a label. A log without an owner entry says nothing about a day, and neither
 * does a log that could not be read. Only days are returned: no id leaves the readings.
 */
export function otherLoginDays(readings: Iterable<SessionReading>, organisationId: string): Set<string> {
  const days = new Set<string>();
  for (const reading of readings) {
    if (reading.owners.some((owner) => owner !== organisationId)) for (const day of reading.days) days.add(day);
  }
  return days;
}

/**
 * The first local day of the logs that say whose they are: of every log with an owner entry, whoever the owner. From
 * that day on the logs can show another login on a day; about an earlier day they say nothing. Undefined when no log
 * names an owner.
 */
export function oldestOwnedDay(readings: Iterable<SessionReading>): string | undefined {
  let oldest: string | undefined;
  for (const { owners, days } of readings) {
    const first = owners.length > 0 ? days[0] : undefined;
    if (first !== undefined && (oldest === undefined || first < oldest)) oldest = first;
  }
  return oldest;
}
