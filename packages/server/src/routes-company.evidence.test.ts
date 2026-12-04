import type { MemberEvidence } from "@teamusage/shared";
import { expect, test } from "vitest";
import { memberSignIn } from "./hosted.fixture.js";
import { ask, asSent, bearer, BEAS_WORK, BOBS_WORK, builtFor, companyWorld, PEOPLE, type Asker, type CompanyWorld, type CompanyWorldOptions } from "./routes-company.fixture.js";

// GET /api/company/evidence: one's own always; another member's only for a name viewer who did not ask for no names.

const NAMES_ON: CompanyWorldOptions = { access: "members", stageNames: "members" };
const NAMES_OFF: CompanyWorldOptions = { access: "members", stageNames: "admins" };
const LIMITED: CompanyWorldOptions = { access: "admins", stageNames: "members" };
const NAMES_QUERIES: Record<string, string>[] = [{}, { names: "off" }];
const NOT_SHOWN = { error: "names are not shown to this asker" };

const evidence = (w: CompanyWorld, asker: Asker, member: string | number, query: Record<string, string> = {}) =>
  ask(w, asker, "/api/company/evidence", { member: String(member), ...query });
const answer = async (res: Response) => ({ status: res.status, body: (await res.json()) as unknown });

/** The evidence in a 200, checked to be team B's `memberId` as the builders give it, with nothing of team A. */
async function evidenceOf(w: CompanyWorld, res: Response, memberId: number): Promise<MemberEvidence> {
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const text = await res.text();
  expect(w.ofA.filter((value) => text.includes(value))).toEqual([]);
  const sent = JSON.parse(text) as MemberEvidence;
  expect(sent).toEqual(asSent(builtFor(w).evidenceFor(memberId)));
  return sent;
}

test.each([
  ["names on", NAMES_ON],
  ["names off", NAMES_OFF],
  ["dashboard limited to admins", LIMITED],
])("a member gets their own evidence, as `me` and by their id, with and without names=off (%s)", async (_, settings) => {
  const w = await companyWorld(settings);
  const { bob } = w.members;
  for (const member of ["me", bob.memberId]) {
    for (const query of NAMES_QUERIES) {
      const own = await evidenceOf(w, await evidence(w, bearer(bob), member, query), bob.memberId);
      expect(own.memberId).toBe(bob.memberId);
      expect(own.days).toHaveLength(28);
      expect(own.days.at(-1)).toMatchObject({ date: "2026-12-03", active: true, fileEdits: BOBS_WORK.edits, linesAdded: BOBS_WORK.linesAdded, linesAddedExisting: BOBS_WORK.linesAddedExisting, linesRemoved: BOBS_WORK.linesRemoved });
    }
  }
});

test("a member who sees names gets another member's evidence, from a machine and from a browser; with names=off only their own", async () => {
  const w = await companyWorld(NAMES_ON);
  const { bea, bob } = w.members;
  for (const asker of [bearer(bob), { Cookie: await memberSignIn(w.app, bob.token) }]) {
    const beas = await evidenceOf(w, await evidence(w, asker, bea.memberId), bea.memberId);
    expect(beas.days.at(-1)).toMatchObject({ fileEdits: BEAS_WORK.edits, linesAdded: BEAS_WORK.linesAdded, linesRemoved: BEAS_WORK.linesRemoved });
    expect(await answer(await evidence(w, asker, bea.memberId, { names: "off" }))).toEqual({ status: 403, body: NOT_SHOWN });
  }
});

test.each([
  ["names off", NAMES_OFF],
  ["dashboard limited to admins, though names are for members", LIMITED],
])("a member who sees no names gets nobody else's evidence, and is not told who exists (%s)", async (_, settings) => {
  const w = await companyWorld(settings);
  const { bea, bob } = w.members;
  const ofATeamMember = 1;
  for (const member of [bea.memberId, ofATeamMember, 999_999]) {
    const res = await evidence(w, bearer(bob), member);
    const text = await res.clone().text();
    expect(await answer(res)).toEqual({ status: 403, body: NOT_SHOWN });
    expect(text).not.toContain(PEOPLE.bea.name);
    expect(text).not.toContain(String(BEAS_WORK.edits));
  }
});

test.each(["owner", "admin", "viewer"] as const)("the %s gets any member's evidence; with names=off nobody's; `me` is no member", async (role) => {
  const w = await companyWorld({ access: "admins" });
  const { bea } = w.members;
  const asker = w.askers[role];
  const beas = await evidenceOf(w, await evidence(w, asker, bea.memberId), bea.memberId);
  expect(beas.days.at(-1)).toMatchObject({ fileEdits: BEAS_WORK.edits });
  expect(await answer(await evidence(w, asker, bea.memberId, { names: "off" }))).toEqual({ status: 403, body: NOT_SHOWN });
  expect(await answer(await evidence(w, asker, "me"))).toEqual({ status: 400, body: { error: "invalid member" } });
});

test("a member of another team, or of none, is not found; a member is named by `me` or a whole number, once", async () => {
  const w = await companyWorld();
  const { owner } = w.askers;
  const ofATeamMember = 1;
  for (const member of [ofATeamMember, 999_999]) expect(await answer(await evidence(w, owner, member))).toEqual({ status: 404, body: { error: "member not found" } });
  for (const member of ["0", "1.5", "bea", ""]) expect(await answer(await evidence(w, owner, member))).toEqual({ status: 400, body: { error: "invalid query" } });
  expect(await answer(await ask(w, owner, "/api/company/evidence"))).toEqual({ status: 400, body: { error: "invalid query" } });
  const twice = await w.app.request(`/api/company/evidence?team=${w.B.publicId}&to=2026-12-03&member=${w.members.bea.memberId}&member=${w.members.bob.memberId}`, { headers: owner });
  expect(await answer(twice)).toEqual({ status: 400, body: { error: "invalid query" } });
});

test("a member who joined after the page's date has no evidence on it", async () => {
  const w = await companyWorld(NAMES_ON);
  const res = await evidence(w, bearer(w.members.bob), "me", { to: "2026-10-01" });
  expect(await answer(res)).toEqual({ status: 404, body: { error: "member not found" } });
});
