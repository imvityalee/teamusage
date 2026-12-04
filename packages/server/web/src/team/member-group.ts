import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import type { TeamContext } from "./card.js";
import { isPlacement, setMemberGroup } from "./groups-api.js";
import { groupFailureText, GROUP_GONE } from "./groups-failure.js";
import type { GroupsStore } from "./groups-store.js";
import { tt } from "./strings.js";

/** A member's group choice in the members table: a list of the team's groups with "No group", saved when it changes. */

/** The list for one member, the member's group chosen. `data-group-select` marks it for the table's change handler. */
export function groupSelect(doc: Document, lang: Lang, store: GroupsStore, member: { id: number; name: string }): HTMLSelectElement {
  const none = h(doc, "option", { value: "" }, tt(lang, "memberGroupNone"));
  const options = store.groups().map((group) => h(doc, "option", { value: String(group.id) }, group.name));
  const select = h(doc, "select", { class: "group-select", "data-group-select": "", "data-id": String(member.id), "aria-label": tt(lang, "memberGroupAria", { name: member.name }) }, none, ...options) as HTMLSelectElement;
  select.value = String(store.groupOf(member.id) ?? "");
  nameChosen(select);
  select.addEventListener("change", () => nameChosen(select));
  return select;
}

/** The chosen group's whole name as the list's title: a long name is cut short in the closed list. */
function nameChosen(select: HTMLSelectElement): void {
  select.title = select.selectedOptions[0]?.textContent ?? "";
}

/**
 * Saves the group `select` shows for `memberId`. The list is held while the request is out (and gets focus back after it); a refusal
 * puts the old group back and is told to `report`, which is given null once a save works. A table drawn anew meanwhile holds another
 * list, so the answer is drawn again; a group that is gone is a reason to read the list again.
 */
export async function saveMemberGroup(ctx: TeamContext, store: GroupsStore, memberId: number, select: HTMLSelectElement, report: (text: string | null) => void): Promise<void> {
  const wanted = select.value === "" ? null : Number(select.value);
  select.disabled = true;
  const result = await setMemberGroup(ctx.team().id, memberId, wanted);
  select.disabled = false;
  if (select.isConnected) select.focus();
  if (result.kind === "unauthorized") return ctx.signedOut();
  if (result.kind === "ok" && isPlacement(result.value?.member)) {
    store.place(memberId, wanted);
    if (!select.isConnected) store.redraw();
    return report(null);
  }
  select.value = String(store.groupOf(memberId) ?? "");
  nameChosen(select);
  report(result.kind === "ok" ? tt(ctx.lang(), "unreadable") : groupFailureText(ctx.lang(), result));
  if (result.kind === "refused" && result.error === GROUP_GONE) void store.read();
}
