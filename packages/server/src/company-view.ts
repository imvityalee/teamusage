import type { CompanyView, MachineClient } from "@teamusage/shared";
import { MIN_PEOPLE_DESCRIBED } from "./company-groups.js";
import type { CompanyModel } from "./company-model.js";
import { tilesWithoutWork } from "./company-tiles.js";
import { trendWithoutNames } from "./company-trend.js";
import type { StageNames } from "./hosted-teams.js";

/** Who asks for the company view: their member, null for an owner, admin or viewer, and whether they may see the team's numbers. */
export type CompanyAsker = { memberId: number | null; teamNumbers: boolean };

/** What an asker receives of the company view: the rows of the spec's access table, and `names=off`. */
export type CompanySight = {
  /** The team's tiles, stages, trend and groups. */
  team: boolean;
  /** A name viewer: a role holder, or a member of a team that shows its dashboard and its names to its members. */
  nameViewer: boolean;
  /** People by name: a name viewer who did not ask for a view without names. */
  names: boolean;
  /** Seats and money: role holders only. */
  seats: boolean;
};

/** What `asker` receives in a team with `stageNames`; `namesOff` is the asker's own wish for a view without names. */
export function sightOf(asker: CompanyAsker, stageNames: StageNames, namesOff: boolean): CompanySight {
  const roleHolder = asker.memberId === null;
  const nameViewer = roleHolder || (asker.teamNumbers && stageNames === "members");
  return { team: asker.teamNumbers, nameViewer, names: nameViewer && !namesOff, seats: roleHolder };
}

/** Whether `asker` may read the evidence of member `memberId`: their own always, another's only with names. */
export function seesEvidenceOf(asker: CompanyAsker, sight: CompanySight, memberId: number): boolean {
  return memberId === asker.memberId || sight.names;
}

/** A member's own score with its evidence; undefined for a role holder, and for a member the view of that date does not hold. */
function ownScore(model: CompanyModel, memberId: number | null): CompanyView["me"] {
  const row = model.people.find((person) => person.memberId === memberId);
  const evidence = memberId === null ? null : model.evidenceFor(memberId);
  return row === undefined || evidence === null ? undefined : { score: row.score, stage: row.stage, isNew: row.isNew, evidence };
}

/** The parts that name people: the people, the lists of those not seen, and the clients of the people in the view. */
function namedParts(model: CompanyModel, clients: readonly MachineClient[]): Pick<CompanyView, "people" | "attention" | "clients"> {
  const inView = new Set(model.people.map((person) => person.memberId));
  return { people: model.people, attention: model.attention, clients: clients.filter((client) => inView.has(client.memberId)) };
}

/**
 * The team's parts as `sight` allows them. With names, all of them. In a name viewer's view without names the small
 * groups are merged and nobody's work counts can be worked out. An asker who is not a name viewer gets no work counts
 * at all and nothing that counts fewer than `MIN_PEOPLE_DESCRIBED` people: in a smaller team, where they know their own
 * score, the median and the stages would give the others', so they get none of the team's parts.
 */
function teamParts(model: CompanyModel, sight: CompanySight): Pick<CompanyView, "tiles" | "stages" | "trend" | "groups"> {
  const { stages, trend } = model;
  if (sight.names) return { tiles: model.tiles, stages, trend, groups: model.groups };
  if (sight.nameViewer) return { tiles: model.tilesWithoutNames, stages, trend, groups: model.groupsMerged };
  if (model.tiles.connected < MIN_PEOPLE_DESCRIBED) return {};
  return { tiles: tilesWithoutWork(model.tiles), stages, trend: trendWithoutNames(trend), groups: model.groupsMerged };
}

/**
 * The answer of `GET /api/company` for one asker: `model` without the parts `sight` does not allow. `readClients` is
 * called only for an asker who sees names.
 */
export function companyViewFor(model: CompanyModel, asker: CompanyAsker, sight: CompanySight, readClients: () => MachineClient[]): CompanyView {
  const view: CompanyView = { scoreVersion: model.scoreVersion, to: model.to, scoreAccounts: model.scoreAccounts };
  const me = ownScore(model, asker.memberId);
  if (me !== undefined) view.me = me;
  if (!sight.team) return view;
  Object.assign(view, teamParts(model, sight));
  if (sight.names) Object.assign(view, namedParts(model, readClients()));
  else if (sight.nameViewer) view.attentionCounts = { notSeen7: model.attention.notSeen7.length, notSeen30: model.attention.notSeen30.length };
  if (sight.seats) view.seats = model.seats;
  return view;
}
