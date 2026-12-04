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
