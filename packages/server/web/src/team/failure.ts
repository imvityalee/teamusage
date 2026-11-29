import type { Lang } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import { sessionRefusedText } from "../site/session-refused.js";
import { tt } from "./strings.js";

/** What the page could not go on with: an answer of the team's request, or the status of a refused `/api/me`. */
export type Failure = ApiResult<unknown> | { kind: "sessionRefused"; status: number };

/**
 * The page's sentence for an answer it cannot go on with: a refusal is named inside the page's own words, drawn as
 * text; the network and a 5xx are "could not be reached"; a 2xx it could not read is said so. A 401 never gets here:
 * it shows the sign-in panel.
 */
export function failureText(lang: Lang, result: Failure): string {
  switch (result.kind) {
    case "sessionRefused":
      return sessionRefusedText(lang, result.status);
    case "refused":
      return result.error === "" ? tt(lang, "refusedBare") : tt(lang, "refusedText", { error: result.error });
    case "ok":
      return tt(lang, "unreadable");
    default:
      return tt(lang, "failedText");
  }
}
