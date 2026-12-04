import { addDays, type CompanyView } from "@teamusage/shared";
import { expect, test } from "vitest";
import { record } from "./app.fixture.js";
import { postFromPage } from "./hosted.fixture.js";
import { ask, bearer, BEAS_WORK, companyWorld, TO, type Asker, type CompanyWorld, type CompanyWorldOptions, type PersonKey } from "./routes-company.fixture.js";

// The review's scenarios of work totals taken apart: by senders without counts in the window (I1), and by two dates (I2).

const ACME = { kind: "team", org: "Acme", plan: "team_premium" };
const NAMES_OFF: CompanyWorldOptions = { access: "members", stageNames: "admins" };
const NAMES_ON: CompanyWorldOptions = { access: "members", stageNames: "members" };
/** A small day of work counts, unlike any of Bea's. */
const SMALL_DAY = { sessions: 1, edits: 2, linesAdded: 3, linesAddedExisting: 1, linesRemoved: 4 };

/** One sync of `who`'s work counts on `date`, beside a usage record of a few tokens that makes no day active. */
async function sendWork(w: CompanyWorld, who: PersonKey, date: string, work: Record<string, number> = SMALL_DAY): Promise<void> {
  const body = { records: [record({ date, account: ACME })], activity: [{ date, agent: "claude", account: ACME, ...work }] };
  const res = await postFromPage(w.app, "/api/usage", body, bearer(w.members[who]));
  if (res.status !== 200) throw new Error(`a sync answered ${res.status}`);
}

/** The answer of `GET /api/company` as `asker`, which must be 200. */
async function viewAs(w: CompanyWorld, asker: Asker, query: Record<string, string> = {}): Promise<CompanyView> {
  const res = await ask(w, asker, "/api/company", query);
  expect(res.status).toBe(200);
  return (await res.json()) as CompanyView;
}

/** The parts of an answer that carry work counts. */
const workIn = (view: CompanyView) => ({ work: view.tiles!.work, engagedShare: view.tiles!.engagedShare, groupWork: JSON.stringify(view.groups).includes('"work"') });
const NO_WORK = { work: null, engagedShare: null, groupWork: false };

test("I1: two members who sent work counts 60 days ago and one who sent in the window are one person: no work totals without names", async () => {
  const w = await companyWorld(NAMES_ON);
  // Bea and Bob sent in the window; Cy sent once, 60 days before it ends.
  await sendWork(w, "cy", addDays(TO, -60));
  expect(workIn(await viewAs(w, w.askers.owner, { names: "off" }))).toEqual(NO_WORK);
  expect(workIn(await viewAs(w, bearer(w.members.bob), { names: "off" }))).toEqual(NO_WORK);
  expect(workIn(await viewAs(w, bearer(w.members.di), { names: "off" }))).toEqual(NO_WORK);
  // With names the totals are there, all three senders of the six months counted.
  expect((await viewAs(w, w.askers.owner)).tiles!.work).toMatchObject({ fileEdits: BEAS_WORK.edits + 41, senders: 3 });
});

test("a name viewer's view without names keeps the work totals while three people have work counts in the window", async () => {
  const w = await companyWorld(NAMES_ON);
  await sendWork(w, "di", addDays(TO, -2));
  for (const asker of [w.askers.owner, w.askers.viewer, bearer(w.members.bob)]) {
    const { tiles } = await viewAs(w, asker, { names: "off" });
    expect(tiles!.work).toMatchObject({ fileEdits: BEAS_WORK.edits + 41 + SMALL_DAY.edits, senders: 3 });
    expect(tiles!.engagedShare).not.toBeNull();
  }
});

test("I2: an asker who is not a name viewer gets no work totals and no engaged share on any date, so two dates subtract to nothing", async () => {
  const w = await companyWorld(NAMES_OFF);
  for (const who of ["bob", "cy", "di"] as const) await sendWork(w, who, addDays(TO, -5));
  // Bea's big day and Bob's own are on TO: four people at work on TO, three on the day before.
  const bob = bearer(w.members.bob);
  for (const to of [TO, addDays(TO, -1)]) {
    for (const names of [{}, { names: "off" }] as Record<string, string>[]) expect(workIn(await viewAs(w, bob, { to, ...names }))).toEqual(NO_WORK);
  }
  // The owner, with and without names, keeps them on both dates.
  for (const to of [TO, addDays(TO, -1)]) {
    expect((await viewAs(w, w.askers.owner, { to })).tiles!.work).not.toBeNull();
    expect((await viewAs(w, w.askers.owner, { to, names: "off" })).tiles!.work).not.toBeNull();
  }
});
