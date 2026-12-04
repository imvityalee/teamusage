import type { CompanyView } from "@teamusage/shared";
import { request, type ApiResult } from "../site/http.js";
import { isTeamId } from "../site/team-param.js";

/** The company page's request: `GET /api/company` (src/routes-company.ts). */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Enough of the answer's shape to draw it: a date and the accounts counted. The parts are read as the server sends them. */
export const isCompanyView = (v: unknown): v is CompanyView =>
  isRecord(v) && typeof v.to === "string" && (v.scoreAccounts === "all" || v.scoreAccounts === "company");

/** The company view of `team` (a checked public id) for the 28 days ending on `to`; `namesOff` asks for the view without names. */
export function getCompany(team: string, to: string, namesOff: boolean): Promise<ApiResult<CompanyView>> {
  if (!isTeamId(team)) throw new RangeError("a team's public id is 16 lowercase hex characters");
  const query = new URLSearchParams({ team, to });
  if (namesOff) query.set("names", "off");
  return request("GET", `/api/company?${query}`);
}
