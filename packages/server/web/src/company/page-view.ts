import type { CompanyView } from "@teamusage/shared";
import type { ApiResult } from "../site/http.js";
import type { MeAnswer } from "../site/session.js";
import type { Failure } from "../team/failure.js";
import { isCompanyView } from "./api.js";

/** What the company page shows: the blocks, or one panel; `busy` is the wait before the one more try. */
export type PageView = "page" | "signedOut" | "notFound" | "failed" | "busy";

/** Who the person is in this team: its name, and whether they may open its team page. */
export type Access = { name: string; manages: boolean };

/** The team the session reaches, or what to show instead: a GitHub user's team of this id, a member's own team. */
export function accessOf(team: string, session: MeAnswer): Access | "signedOut" | "notFound" | "failed" {
  if (session.kind === "none") return "signedOut";
  if (session.kind !== "me") return "failed";
  const { me } = session;
  if (me.kind === "member") return me.team.id === team ? { name: me.team.name, manages: false } : "notFound";
  const found = me.teams.find((t) => t.id === team);
  return found === undefined ? "notFound" : { name: found.name, manages: found.role !== "viewer" };
}

/** Whether the server refused the view for the size of the team (409): waiting does not help, so the page offers no new try. */
export const isTooLarge = (failure: Failure): boolean => failure.kind === "refused" && failure.status === 409;

/** The view of the company's answer: a 401 is the sign-in panel; a 404 and a 403 read alike; a 429 with a wait is the busy one. */
export function answerView(result: ApiResult<CompanyView>): PageView {
  if (result.kind === "unauthorized") return "signedOut";
  if (result.kind === "refused") {
    if (result.status === 404 || result.status === 403) return "notFound";
    return result.status === 429 && result.retryAfterSec !== undefined ? "busy" : "failed";
  }
  return result.kind === "ok" && isCompanyView(result.value) ? "page" : "failed";
}
