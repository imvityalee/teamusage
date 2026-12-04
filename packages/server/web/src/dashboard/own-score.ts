import type { MemberStage } from "@teamusage/shared";
import { getCompany } from "../company/api.js";
import { stageLabel } from "../company/stages.js";
import { tc } from "../company/strings.js";
import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { companyPath } from "../site/team-param.js";
import type { Chrome } from "./chrome.js";
import { dt } from "./strings.js";

/** A member's own "stage · score" on their own page: read from the company page's answer, never for anyone else. */

type Own = { memberId: number; team: string; stage: MemberStage; score: number };

/**
 * Asks `/api/company` for each own page until the member's score comes, then keeps it. Any other answer (an error, a busy
 * team, a role holder's answer) leaves the page as it is and is asked again with the page's next load. `changed` runs when a score arrives.
 */
export function ownScore(changed: () => void) {
  let asked: number | null = null;
  let own: Own | null = null;

  return {
    /** Called as the page of member `memberId` is shown for the 28 days ending on `to`. Asks only on a hosted server and for the session's own member. */
    async ask(chrome: Chrome | null, memberId: number, to: string): Promise<void> {
      if (chrome === null || chrome.companyTeam === null || chrome.ownMemberId !== memberId || asked === memberId) return;
      asked = memberId;
      const res = await getCompany(chrome.companyTeam, to, false);
      if (res.kind !== "ok" || res.value.me === undefined) {
        asked = null; // no score came: the next load of the page asks again
        return;
      }
      own = { memberId, team: chrome.companyTeam, stage: res.value.me.stage, score: res.value.me.score };
      changed();
    },
    /** The score to draw on the page of member `memberId`, or null. */
    of: (memberId: number): Own | null => (own?.memberId === memberId ? own : null),
  };
}

/** "Usage score  Daily · 83  How this is counted", the last a link to the company page of the own team, where the formula is explained. */
export function renderOwnScore(doc: Document, lang: Lang, own: Own): HTMLElement {
  const value = tc(lang, "stageScore", { stage: stageLabel(lang, own.stage), score: own.score });
  return h(
    doc,
    "p",
    { class: "own-score" },
    h(doc, "span", { class: "own-label" }, dt(lang, "ownScore")),
    h(doc, "span", { class: "own-value" }, value),
    h(doc, "a", { href: companyPath(own.team) }, tc(lang, "howTo")),
  );
}
