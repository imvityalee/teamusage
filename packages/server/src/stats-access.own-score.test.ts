import { expect, test } from "vitest";
import { openDb, type Db } from "./db.js";
import { hostedTeam } from "./hosted.fixture.js";
import type { Session } from "./sessions.js";
import { statsAccess } from "./stats-access.js";
import { authenticate, forTeam } from "./team-data.js";
import { reg } from "./team-data.fixture.js";

// `ownScoreSessions`, which only the company view sets: a member's session of a team limited to its admins reads as
// its member, without the team's numbers. Without it, as for the dashboard's statistics, that session is 401.

const UNAUTHORIZED = { ok: false, status: 401, error: "unauthorized" };
type AccessArgs = Partial<Parameters<typeof statsAccess>[1]>;
const accessOn = (db: Db, over: AccessArgs) =>
  statsAccess(db, { demoTeamId: undefined, token: undefined, who: null, session: null, teamParam: undefined, codeSessions: false, ...over });

/** A member's session of a new team of `access`, made after another team so that no id is another's. */
function memberSessionOf(db: Db, access: "members" | "admins"): Session {
  hostedTeam(db, { githubId: 7, login: "first" }, "members");
  const team = hostedTeam(db, { githubId: 8, login: "owner" }, access).team;
  forTeam(db, team.id).registerMachine(reg("d".repeat(32), { email: "dee@example.com" }));
  const { token } = forTeam(db, team.id).registerMachine(reg("c".repeat(32), { email: "cy@example.com" }));
  return { kind: "member", ...authenticate(db, token)! };
}

test("a member's session of a team limited to its admins reads its own member, without the team's numbers, only where the caller asks so", () => {
  const db = openDb(":memory:");
  const session = memberSessionOf(db, "admins");
  if (session.kind !== "member") throw new Error("not a member's session");
  expect(accessOn(db, { session, ownScoreSessions: true })).toEqual({ ok: true, teamId: session.teamId, member: { memberId: session.memberId }, teamNumbers: false });
  expect(accessOn(db, { session, ownScoreSessions: false })).toEqual(UNAUTHORIZED);
  expect(accessOn(db, { session })).toEqual(UNAUTHORIZED);
});

test("in a team open to its members the setting changes nothing", () => {
  const db = openDb(":memory:");
  const session = memberSessionOf(db, "members");
  expect(accessOn(db, { session, ownScoreSessions: true })).toEqual(accessOn(db, { session }));
});
