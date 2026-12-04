import type { AccountLabel, ActivityRecord } from "@teamusage/shared";
import type { EditLines } from "./applied-edit.js";

interface Day extends EditLines {
  date: string;
  account: AccountLabel;
  sessions: Set<string>;
  edits: number;
}

const labelKey = (a: AccountLabel): string => JSON.stringify([a.kind, a.org ?? null, a.plan ?? null]);

/** The work counts of each day and account label, added up as sessions and edits are found. */
export class DayTotals {
  private readonly days = new Map<string, Day>();

  private day(date: string, account: AccountLabel): Day {
    const key = `${date} ${labelKey(account)}`;
    let day = this.days.get(key);
    if (!day) {
      day = { date, account, sessions: new Set(), edits: 0, linesAdded: 0, linesAddedExisting: 0, linesRemoved: 0 };
      this.days.set(key, day);
    }
    return day;
  }

  /** The person wrote in `session` on `date`; a session counts once a day. */
  addSession(account: AccountLabel, date: string, session: string): void {
    this.day(date, account).sessions.add(session);
  }

  addEdit(account: AccountLabel, date: string, lines: EditLines): void {
    const day = this.day(date, account);
    day.edits++;
    day.linesAdded += lines.linesAdded;
    day.linesAddedExisting += lines.linesAddedExisting;
    day.linesRemoved += lines.linesRemoved;
  }

  /** One record per day and label, by date and then by label. */
  records(agent: string): ActivityRecord[] {
    return [...this.days.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, d]) => ({
        date: d.date,
        agent,
        account: d.account,
        sessions: d.sessions.size,
        edits: d.edits,
        linesAdded: d.linesAdded,
        linesAddedExisting: d.linesAddedExisting,
        linesRemoved: d.linesRemoved,
      }));
  }
}
