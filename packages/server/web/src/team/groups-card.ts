import { counted, h } from "../dom.js";
import type { Lang } from "../lang.js";
import type { ApiResult } from "../site/http.js";
import type { Card, TeamContext } from "./card.js";
import { failureText } from "./failure.js";
import { askToDeleteGroup } from "./group-delete.js";
import { groupForm, type GroupFields, type GroupForm } from "./group-form.js";
import { groupRow } from "./group-row.js";
import { addGroup, changeGroup, isGroup, type Group } from "./groups-api.js";
import { groupFailureText, GROUP_GONE } from "./groups-failure.js";
import type { GroupsStore } from "./groups-store.js";
import { tt } from "./strings.js";

/**
 * The Groups card, for the owner and the admins: the team's groups, each with its headcount and "Edit" and "Delete", and a form
 * that adds one. Every refusal of the server is said in the form it came from, in the page's language, except that a group
 * which is gone is said in the card's own notice, for the form is closed as the list is read again; the list is the store's.
 */
export function groupsCard(ctx: TeamContext, store: GroupsStore): Card {
  const { doc } = ctx;
  const lang = (): Lang => ctx.lang();
  const title = h(doc, "h2", { id: "groups-title", tabindex: "-1" });
  const loading = h(doc, "p", { class: "card-note" });
  const problem = h(doc, "p", { id: "groups-error", class: "notice warn", role: "alert", hidden: "" });
  const retry = h(doc, "button", { type: "button", id: "groups-retry", class: "btn quiet compact", hidden: "" }) as HTMLButtonElement;
  /** Said when the group being changed was deleted meanwhile; the form it came from is gone by then. */
  const gone = h(doc, "p", { id: "groups-notice", class: "notice warn", role: "status", hidden: "" });
  const empty = h(doc, "p", { id: "groups-empty", class: "card-note", role: "status" });
  const list = h(doc, "ul", { class: "roles-list groups-list" });
  const adding = newForm();
  const element = h(doc, "section", { id: "groups-card", class: "card", "aria-labelledby": "groups-title" }, title, loading, problem, retry, gone, empty, list, adding.element);
  /** The group being edited, and its form. */
  let editing: { id: number; form: GroupForm } | null = null;
  let wasGone = false;

  function newForm(): GroupForm {
    const form: GroupForm = groupForm(doc, {
      lang,
      start: { name: "", headcount: "" },
      submit: "groupAdd",
      busy: "groupAdding",
      onSubmit: (fields) => void add(form, fields),
    });
    return form;
  }

  /** The outcome of a write: the group it answers with, or the form's sentence for what went wrong (a 401 is the page's). */
  function outcome(result: ApiResult<{ group: Group }>, form: GroupForm): Group | null {
    if (result.kind === "unauthorized") {
      ctx.signedOut();
      return null;
    }
    if (result.kind === "ok" && isGroup(result.value?.group)) {
      wasGone = false;
      return result.value.group;
    }
    if (result.kind === "refused" && result.error === GROUP_GONE) {
      wasGone = true;
      void store.read().then(() => stopEditing());
    } else form.error(() => (result.kind === "ok" ? tt(lang(), "unreadable") : groupFailureText(lang(), result)));
    return null;
  }

  async function add(form: GroupForm, fields: GroupFields): Promise<void> {
    form.busy(true);
    const group = outcome(await addGroup(ctx.team().id, fields), form);
    form.busy(false);
    if (group === null) return;
    form.error(null);
    form.clear();
    store.put(group);
  }

  async function save(form: GroupForm, id: number, fields: GroupFields): Promise<void> {
    form.busy(true);
    const group = outcome(await changeGroup(ctx.team().id, id, fields), form);
    form.busy(false);
    if (group === null) return;
    store.put(group);
    stopEditing(id);
  }

  /** Closes the edit form of the group `id` (any, without one) and gives focus back to its "Edit". */
  function stopEditing(id?: number): void {
    const was = editing?.id ?? id;
    editing = null;
    paint();
    if (was !== undefined) list.querySelector<HTMLElement>(`[data-edit="${was}"]`)?.focus();
  }

  function editForm(group: Group): GroupForm {
    const form: GroupForm = groupForm(doc, {
      lang,
      start: { name: group.name, headcount: group.headcount === null ? "" : String(group.headcount) },
      submit: "save",
      busy: "saving",
      onSubmit: (fields) => void save(form, group.id, fields),
      onCancel: () => stopEditing(group.id),
    });
    return form;
  }

  function startEditing(group: Group): void {
    editing = { id: group.id, form: editForm(group) };
    paint();
    editing.form.name.focus();
  }

  function rows(): HTMLElement[] {
    return store.groups().map((group) => {
      if (editing?.id === group.id) return h(doc, "li", { class: "role-row group-row", "data-group-id": String(group.id) }, editing.form.element);
      return groupRow(doc, lang(), group, {
        onEdit: () => startEditing(group),
        onDelete: (opener) => askToDeleteGroup(ctx, store, group, opener, () => title.focus()),
      });
    });
  }

  function paint(): void {
    const l = lang();
    const groups = store.groups();
    if (!groups.some((g) => g.id === editing?.id)) editing = null;
    editing?.form.paint();
    title.replaceChildren(...(store.loaded() ? counted(doc, l, tt(l, "groupsTitle"), groups.length) : [tt(l, "groupsTitle")]));
    loading.hidden = store.loaded() || store.problem() !== null;
    loading.textContent = tt(l, "groupsLoading");
    const failed = store.problem();
    problem.hidden = retry.hidden = failed === null;
    problem.textContent = failed === null ? "" : `${tt(l, "groupsLoadFailed")} ${failureText(l, failed)}`;
    retry.textContent = tt(l, "tryAgain");
    gone.hidden = !wasGone;
    gone.textContent = tt(l, "groupErrGone");
    empty.textContent = store.loaded() && groups.length === 0 ? tt(l, "groupsEmpty") : "";
    list.replaceChildren(...rows());
    adding.element.hidden = !store.loaded();
    adding.paint();
  }

  retry.addEventListener("click", () => void store.read());
  store.onChange(paint);
  paint();
  return { element, paint };
}
