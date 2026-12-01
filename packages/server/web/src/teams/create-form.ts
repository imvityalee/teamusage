import type { ApiResult } from "../site/http.js";
import { INVALID_NAME, isTeamNameInput } from "../site/team-name.js";
import { isTeamId } from "../site/team-param.js";
import { MAX_OWNED } from "./teams.js";

/** The "Name your team" form: what is wrong with it before it is sent, and what the server's answer means. */

/** The server's own texts of the refusals the page knows (`src/routes-teams.ts`). */
const OWNS_MOST = `you already own ${MAX_OWNED} teams`;
export const SIGN_UPS_PAUSED = "sign-ups are paused";
export const BY_APPROVAL = "team creation is by approval";

/** What is wrong with the form before it is sent: the name (empty or over the server's limit once trimmed), the choice (none made), or nothing. */
export function checkForm(name: string, access: string | null): "name" | "access" | null {
  if (!isTeamNameInput(name)) return "name";
  return access === "members" || access === "admins" ? null : "access";
}

/** `refused`: a refusal the page does not know, with the server's text (`serverText`) to show inside the page's sentence. */
export type CreateError = "name" | "ownsMost" | "paused" | "refused" | "failed" | "network";
export type CreateOutcome =
  | { kind: "created"; team: string }
  | { kind: "signedOut" }
  /** The person is not on the list (any more): the page asks the server who they are again. */
  | { kind: "notListed" }
  | { kind: "error"; error: CreateError; serverText?: string };

const error = (e: CreateError): CreateOutcome => ({ kind: "error", error: e });

/** What the answer to `POST /api/teams` means. Only the new team's id is read from a 201; its code is never looked at. */
export function createOutcome(result: ApiResult<{ team: { id: string } }>): CreateOutcome {
  switch (result.kind) {
    case "ok": {
      const id = result.value?.team?.id;
      return typeof id === "string" && isTeamId(id) ? { kind: "created", team: id } : error("failed");
    }
    case "unauthorized":
      return { kind: "signedOut" };
    case "network":
      return error("network");
    case "failed":
      return error("failed");
    case "refused":
      if (result.status === 403 && result.error === BY_APPROVAL) return { kind: "notListed" };
      if (result.status === 409 && result.error === OWNS_MOST) return error("ownsMost");
      if (result.status === 503 && result.error === SIGN_UPS_PAUSED) return error("paused");
      if (result.status === 400 && result.error === INVALID_NAME) return error("name");
      return result.error === "" ? error("failed") : { kind: "error", error: "refused", serverText: result.error };
  }
}
