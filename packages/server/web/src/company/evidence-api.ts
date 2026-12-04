import type { MemberEvidence } from "@teamusage/shared";
import { request, type ApiResult } from "../site/http.js";
import { isTeamId } from "../site/team-param.js";

/** The request for another member's evidence: `GET /api/company/evidence` (src/routes-company.ts). */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Enough of the answer's shape to draw it: the score, its version, its parts and its days. */
export const isEvidence = (v: unknown): v is MemberEvidence =>
  isRecord(v) && typeof v.score === "number" && typeof v.version === "number" && typeof v.stage === "string" && isRecord(v.parts) && Array.isArray(v.days);

export function getEvidence(team: string, to: string, memberId: number): Promise<ApiResult<MemberEvidence>> {
  if (!isTeamId(team)) throw new RangeError("a team's public id is 16 lowercase hex characters");
  return request("GET", `/api/company/evidence?${new URLSearchParams({ team, to, member: String(memberId) })}`);
}
