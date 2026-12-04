import type { CompanyView } from "@teamusage/shared";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { stageLabel } from "./stages.js";
import { tc } from "./strings.js";

/** A member's own "stage · score" block above the tiles. The evidence under it is `#own-evidence`, outside this block. */

/**
 * `onlyOwn`: the answer holds no figure of the team. Two cases give that and the page cannot tell them apart: the team limits
 * its dashboard to admins, or it shows its figures but fewer than three people are connected. The one sentence fits both.
 */
export function ownScore(doc: Document, lang: Lang, me: NonNullable<CompanyView["me"]>, onlyOwn: boolean): HTMLElement {
  const lines = [h(doc, "p", { class: "own-note" }, tc(lang, "ownNote"))];
  if (me.isNew) lines.push(h(doc, "p", { class: "own-new" }, tc(lang, "ownNew")));
  if (onlyOwn) lines.push(h(doc, "p", { class: "own-only" }, tc(lang, "ownNoFigures")));
  const value = tc(lang, "stageScore", { stage: stageLabel(lang, me.stage), score: me.score });
  return h(doc, "section", { class: "block own" }, h(doc, "h2", {}, tc(lang, "ownTitle")), h(doc, "p", { class: "own-value" }, value), ...lines);
}
