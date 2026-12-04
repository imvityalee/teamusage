import { addDays } from "@teamusage/shared";
import { expect, test } from "vitest";
import { attentionOf, lastActiveDays } from "./company-attention.js";
import { day, member, TO } from "./company-builders.fixture.js";
import type { CompanyMember } from "./company-members.js";
import type { MemberDayRow } from "./company-rows.js";

const ago = (days: number) => addDays(TO, -days);
const attention = (members: CompanyMember[], rows: MemberDayRow[]) => attentionOf(members, lastActiveDays(rows), TO);
const ids = (members: CompanyMember[], rows: MemberDayRow[]) => {
  const { notSeen7, notSeen30 } = attention(members, rows);
  return [notSeen7.map((entry) => entry.memberId), notSeen30.map((entry) => entry.memberId)];
};

test("a member's last active day is the latest day with any tokens; a day without tokens is not one", () => {
  const rows = [day(7, ago(9), 0, { allTokens: 3 }), day(7, ago(20)), day(7, ago(2), 0, { allTokens: 0 }), day(8, ago(1))];
  expect([...lastActiveDays(rows)]).toEqual([[7, ago(9)], [8, ago(1)]]);
});

test("not seen for more than 7 days: seven is not enough, eight is; more than 30: thirty is not, thirty-one is", () => {
  const members = [7, 8, 9, 10, 11].map((id) => member(id));
  const rows = [day(7, TO), day(8, ago(7)), day(9, ago(8)), day(10, ago(30)), day(11, ago(31))];
  expect(ids(members, rows)).toEqual([[9, 10], [11]]);
});

test("an entry names the member, the last active day and the last sync", () => {
  const who = member(7, { lastSyncAt: "2026-12-02T10:00:00.000Z" });
  expect(attention([who], [day(7, ago(12))])).toEqual({ notSeen7: [{ memberId: 7, lastActiveDay: ago(12), lastSyncAt: "2026-12-02T10:00:00.000Z" }], notSeen30: [] });
  expect(attention([member(7, { lastSyncAt: null })], []).notSeen30).toEqual([{ memberId: 7, lastActiveDay: null, lastSyncAt: null }]);
});

test("a member without usage is counted from the day they joined: within the last 7 days they are not listed", () => {
  const joined = (id: number, days: number) => member(id, { joinedAt: `${ago(days)}T08:00:00.000Z` });
  expect(ids([joined(7, 0), joined(8, 7), joined(9, 8), joined(10, 30), joined(11, 31)], [])).toEqual([[9, 10], [11]]);
});

test("a member who joined lately but whose usage is old is listed by the usage", () => {
  expect(ids([member(7, { joinedAt: `${ago(1)}T08:00:00.000Z` })], [day(7, ago(40))])).toEqual([[], [7]]);
});
