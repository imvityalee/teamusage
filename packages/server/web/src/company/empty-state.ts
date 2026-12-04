import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { teamPath } from "../site/team-param.js";
import { tc } from "./strings.js";

/** What a team without a member and without a group sees instead of empty blocks: what to do next, and for whom it is a link. */

/** `teamId`: the team whose page the owner or an admin is sent to for the code; null for someone who has no such page. */
export function emptyState(doc: Document, lang: Lang, teamId: string | null): HTMLElement {
  const text = tc(lang, teamId === null ? "emptyMember" : "emptyManager");
  const children = [h(doc, "h2", {}, tc(lang, "emptyTitle")), h(doc, "p", { class: "empty-text" }, text)];
  if (teamId !== null) children.push(h(doc, "a", { class: "btn quiet compact", href: teamPath(teamId) }, tc(lang, "openTeam")));
  return h(doc, "section", { class: "block empty" }, ...children);
}
