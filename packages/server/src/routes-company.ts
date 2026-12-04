import { isUsageDate, type CompanyView, type MemberEvidence } from "@teamusage/shared";
import type { Context, Hono } from "hono";
import type { RouteContext } from "./app-context.js";
import { machineClients } from "./company-members.js";
import { buildCompany, type CompanyModel } from "./company-model.js";
import { companyViewFor, seesEvidenceOf, sightOf, type CompanyAsker, type CompanySight } from "./company-view.js";
import { teamById, type TeamInfo } from "./hosted-teams.js";
import { fail } from "./http.js";
import { statsTooLargeAnswer } from "./limit-answers.js";
import { COMPANY_BOUNDS, StatsTooLargeError } from "./stats-bounds.js";
import { parseMemberId } from "./stats-query.js";
import { requestStatsAccess } from "./stats-request.js";
import { TEAM_NOT_FOUND } from "./team-access.js";

/** What an asker hears who asks for another member's evidence and may not see names, whether that member exists or not. */
export const NAMES_NOT_SHOWN = "names are not shown to this asker";

/** A request for the company view that may be answered: the team, the date, who asks and what they receive. */
type Asked = { team: TeamInfo; to: string; asker: CompanyAsker; sight: CompanySight };

/** The date and the wish for a view without names; a string is the 400's error. A repeated parameter is ambiguous, so it is refused. */
function parseQuery(c: Context, now: Date): { to: string; namesOff: boolean } | string {
  if (["to", "names", "member", "team"].some((key) => (c.req.queries(key)?.length ?? 0) > 1)) return "invalid query";
  const { to, names } = c.req.query();
  if (names !== undefined && names !== "off") return "invalid query";
  // A day is the person's local day, so the latest one is the server's tomorrow, as for a sync.
  if (to === undefined || !isUsageDate(to, now)) return "invalid date";
  return { to, namesOff: names === "off" };
}

/** The member a request for evidence names: `me` is the asker's own member; otherwise the answer that refuses it. */
function askedMember(c: Context, asker: CompanyAsker): number | Response {
  const { member } = c.req.query();
  if (member === "me") return asker.memberId ?? fail(c, 400, "invalid member");
  return (member === undefined ? null : parseMemberId(member)) ?? fail(c, 400, "invalid query");
}

/** The company view of a hosted team and one member's evidence. Each answer holds what its asker may see and no more. */
export function companyRoutes(app: Hono, ctx: RouteContext): void {
  const { db, opts, statsWork } = ctx;
  const bounds = opts.companyBounds ?? COMPANY_BOUNDS;

  /** Who asks about which team and date; otherwise the answer that refuses the request. Never stored by a cache. */
  const asked = (c: Context): Asked | Response => {
    c.header("Cache-Control", "no-store");
    // A member's browser in a team limited to its admins reads its own score here, though not the dashboard's statistics.
    const access = requestStatsAccess(ctx, c, { ownScoreSessions: true });
    if (!access.ok) return fail(c, access.status, access.error);
    const team = teamById(db, access.teamId);
    if (team === null) return fail(c, 404, TEAM_NOT_FOUND);
    const query = parseQuery(c, new Date(ctx.now()));
    if (typeof query === "string") return fail(c, 400, query);
    const asker = { memberId: access.member?.memberId ?? null, teamNumbers: access.teamNumbers };
    return { team, to: query.to, asker, sight: sightOf(asker, team.stageNames, query.namesOff) };
  };

  /** Builds the team's view inside its statistics time and answers with what `pick` takes from it. */
  const answer = (c: Context, { team, to }: Asked, pick: (model: CompanyModel) => CompanyView | MemberEvidence | Response): Response => {
    const busy = statsWork.busy(c, team.id);
    if (busy) return busy;
    try {
      const picked = statsWork.timed(team.id, () => pick(buildCompany(db, team.id, to, { scoreAccounts: team.scoreAccounts }, bounds)));
      return picked instanceof Response ? picked : c.json(picked);
    } catch (err) {
      if (err instanceof StatsTooLargeError) return statsTooLargeAnswer(c, err.message);
      throw err;
    }
  };

  app.get("/api/company", (c) => {
    const request = asked(c);
    if (request instanceof Response) return request;
    return answer(c, request, (model) => companyViewFor(model, request.asker, request.sight, () => machineClients(db, request.team.id)));
  });

  app.get("/api/company/evidence", (c) => {
    const request = asked(c);
    if (request instanceof Response) return request;
    const memberId = askedMember(c, request.asker);
    if (memberId instanceof Response) return memberId;
    if (!seesEvidenceOf(request.asker, request.sight, memberId)) return fail(c, 403, NAMES_NOT_SHOWN);
    return answer(c, request, (model) => model.evidenceFor(memberId) ?? fail(c, 404, "member not found"));
  });
}
