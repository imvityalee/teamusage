import type { MachineClient, MemberEvidence, PersonRow } from "@teamusage/shared";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import { failureText } from "../team/failure.js";
import { getEvidence, isEvidence } from "./evidence-api.js";
import { evidenceBody } from "./evidence.js";
import { infoDialog } from "./info-dialog.js";
import { clientOf } from "./people-data.js";
import { tc, type CompanyKey } from "./strings.js";

/** Another person's evidence in a dialog: it opens at once, says it is waiting, then holds the evidence or one sentence about why not. */

export type EvidenceContext = { doc: Document; lang: Lang; team: string; to: string; clients: readonly MachineClient[] };

/** The server's two own refusals and its busy answer have sentences of their own; the rest are the page's. */
function failureKey(result: ApiResult<MemberEvidence>): CompanyKey | null {
  if (result.kind !== "refused") return null;
  if (result.status === 403) return "evidenceNoNames";
  if (result.status === 404) return "evidenceGone";
  return result.status === 429 ? "evidenceBusy" : null;
}

function content(ctx: EvidenceContext, person: PersonRow, result: ApiResult<MemberEvidence>): HTMLElement {
  const { doc, lang } = ctx;
  if (result.kind === "ok" && isEvidence(result.value)) {
    const { lastSyncAt, sentWorkCounts } = person.completeness;
    return evidenceBody(doc, lang, result.value, { sentWorkCounts, lastSyncAt, version: clientOf(ctx.clients, person.memberId)?.version ?? null });
  }
  const key = failureKey(result);
  return h(doc, "p", { role: "alert", class: "notice warn" }, key === null ? failureText(lang, result) : tc(lang, key));
}

export function openEvidenceDialog(ctx: EvidenceContext, person: PersonRow, opener: HTMLElement): void {
  const { doc, lang } = ctx;
  const slot = h(doc, "div", { class: "evidence-slot" }, h(doc, "p", { role: "status" }, tc(lang, "evidenceLoading")));
  let closed = false;
  infoDialog(doc, lang, { title: tc(lang, "evidenceOf", { name: person.name }), content: [slot], opener, onClose: () => (closed = true) });
  void getEvidence(ctx.team, ctx.to, person.memberId).then((result) => {
    if (!closed) slot.replaceChildren(content(ctx, person, result));
  });
}
