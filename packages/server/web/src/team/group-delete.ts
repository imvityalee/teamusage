import { h } from "../dom.js";
import type { TeamContext } from "./card.js";
import { openFlow, type Flow } from "./dialog-flow.js";
import { removeGroup, type Group } from "./groups-api.js";
import { groupFailureText } from "./groups-failure.js";
import type { GroupsStore } from "./groups-store.js";
import { tt } from "./strings.js";

/** "Delete" on a group: a dialog that says its members stay in the team, then one request. */

/** Opens the dialog for `group`; `opener` gets focus back when it closes, `done` is called after the group is gone. */
export function askToDeleteGroup(ctx: TeamContext, store: GroupsStore, group: Group, opener: HTMLElement, done: () => void): void {
  const lang = ctx.lang();
  const text = h(ctx.doc, "p", {}, tt(lang, "groupDeleteText"));

  async function remove(flow: Flow): Promise<void> {
    const result = await flow.send(() => removeGroup(ctx.team().id, group.id));
    if (result === null) return;
    if (result.kind === "ok" || (result.kind === "refused" && result.status === 404)) {
      store.drop(group.id);
      flow.dialog.close();
      return done();
    }
    flow.fail(groupFailureText(ctx.lang(), result));
  }

  const flow: Flow = openFlow(ctx, {
    title: tt(lang, "groupDeleteTitle", { name: group.name }),
    content: [text],
    confirm: tt(lang, "groupDeleteConfirm"),
    busy: tt(lang, "deleting"),
    tone: "danger",
    opener,
    onConfirm: () => void remove(flow),
  });
}
