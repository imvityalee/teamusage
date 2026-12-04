import { MAX_DISPLAY_NAME_CHARS } from "@teamusage/shared";
import { count } from "../format.js";
import type { Lang } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import { failureText } from "./failure.js";
import { MAX_HEADCOUNT } from "./groups-api.js";
import { tt, type TeamKey } from "./strings.js";

/** The page's sentence for a refused group write: each text the server's group routes refuse with, in the page's language. */

/** What the server answers when the group asked for was deleted meanwhile (`GROUP_REFUSALS` holds its sentence). */
export const GROUP_GONE = "group not found";

/** The server's own refusal texts (`src/routes-team-groups.ts`, `src/team-access.ts`), each with the sentence that says it. */
export const GROUP_REFUSALS: Record<string, TeamKey> = {
  "invalid name": "groupErrName",
  "invalid headcount": "groupErrHeadcount",
  "this team has 50 groups; delete one first": "groupErrLimit",
  "this team already has a group of that name": "groupErrDuplicate",
  [GROUP_GONE]: "groupErrGone",
  "member not found": "memberErrGone",
  "your role does not allow this": "roleErr",
};

/** The most groups a team holds (`MAX_GROUPS_PER_TEAM` in `src/groups.ts`, which a test compares). */
export const MAX_GROUPS = 50;

/** The sentence for an answer that was not a success; a refusal the page has no sentence for is said as `failureText` says it. */
export function groupFailureText(lang: Lang, result: ApiResult<unknown>): string {
  const key = result.kind === "refused" ? GROUP_REFUSALS[result.error] : undefined;
  if (key === undefined) return failureText(lang, result);
  const max = key === "groupErrName" ? MAX_DISPLAY_NAME_CHARS : key === "groupErrLimit" ? MAX_GROUPS : MAX_HEADCOUNT;
  return tt(lang, key, { max: count(lang, max) });
}

/** What the form says for a headcount that is not a whole number: the server's own sentence for a headcount it refuses. */
export const headcountRefusal = (lang: Lang): string => groupFailureText(lang, { kind: "refused", status: 400, error: "invalid headcount" });
