import { h } from "../dom.js";
import type { Lang } from "../lang.js";
import { uniqueId } from "../site/dialog.js";
import { headcountRefusal } from "./groups-failure.js";
import { tt, type TeamKey } from "./strings.js";

/** The form that names a group and gives its headcount: the card's "Add group" and a row's edit. */

export type GroupFields = { name: string; headcount: number | null };

export type GroupForm = {
  element: HTMLFormElement;
  name: HTMLInputElement;
  /** The fields as typed now, whether they are valid or not. */
  draft(): { name: string; headcount: string };
  /** Says what `text` gives in the form, again in the new language after a switch; with null, nothing. */
  error(text: (() => string) | null): void;
  /** While a request is out the button says what is going on and a second press does nothing; no control is disabled, so focus stays. */
  busy(on: boolean): void;
  /** Writes the form's words again, in the page's language. */
  paint(): void;
  /** Empties the fields. */
  clear(): void;
};

export type GroupFormOptions = {
  lang(): Lang;
  start: { name: string; headcount: string };
  submit: TeamKey;
  busy: TeamKey;
  /** What the submit sends: the name as typed and the headcount, which is null when left empty. A headcount that is not a whole number is refused here. */
  onSubmit(fields: GroupFields): void;
  /** Given, the form has a Cancel button. */
  onCancel?(): void;
};

/** The headcount typed: null when empty, a whole number for digits, `"invalid"` for anything else. */
export function parseHeadcount(text: string): number | null | "invalid" {
  const typed = text.trim();
  if (typed === "") return null;
  return /^\d{1,15}$/.test(typed) ? Number(typed) : "invalid";
}

export function groupForm(doc: Document, o: GroupFormOptions): GroupForm {
  const id = uniqueId("group-form");
  const nameInput = h(doc, "input", { id: `${id}-name`, type: "text", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false" }) as HTMLInputElement;
  const countInput = h(doc, "input", { id: `${id}-count`, type: "text", inputmode: "numeric", autocomplete: "off", "aria-describedby": `${id}-hint` }) as HTMLInputElement;
  nameInput.value = o.start.name;
  countInput.value = o.start.headcount;
  const nameLabel = h(doc, "label", { for: nameInput.id });
  const countLabel = h(doc, "label", { for: countInput.id });
  const hint = h(doc, "span", { id: `${id}-hint`, class: "small field-hint" });
  const problem = h(doc, "p", { class: "notice warn", role: "alert", hidden: "" });
  const submit = h(doc, "button", { type: "submit", class: "btn primary compact" }) as HTMLButtonElement;
  const cancel = o.onCancel === undefined ? null : (h(doc, "button", { type: "button", class: "btn quiet compact", "data-action": "cancel-group" }) as HTMLButtonElement);
  const fields = h(doc, "div", { class: "group-fields" }, h(doc, "div", { class: "field" }, nameLabel, nameInput), h(doc, "div", { class: "field" }, countLabel, countInput, hint));
  const element = h(doc, "form", { class: "group-form", novalidate: "" }, fields, problem, h(doc, "div", { class: "group-buttons" }, submit, ...(cancel === null ? [] : [cancel]))) as HTMLFormElement;
  let busy = false;
  let say: (() => string) | null = null;

  function paint(): void {
    const lang = o.lang();
    nameLabel.textContent = tt(lang, "groupNameLabel");
    countLabel.textContent = tt(lang, "groupHeadcountLabel");
    hint.textContent = tt(lang, "groupHeadcountHint");
    submit.textContent = tt(lang, busy ? o.busy : o.submit);
    if (cancel !== null) cancel.textContent = tt(lang, "cancel");
    problem.hidden = say === null;
    problem.textContent = say?.() ?? "";
  }

  element.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    const headcount = parseHeadcount(countInput.value);
    if (headcount === "invalid") return error(() => headcountRefusal(o.lang()));
    error(null);
    o.onSubmit({ name: nameInput.value, headcount });
  });
  cancel?.addEventListener("click", () => o.onCancel?.());

  function error(text: (() => string) | null): void {
    say = text;
    paint();
  }

  paint();
  return {
    element,
    name: nameInput,
    draft: () => ({ name: nameInput.value, headcount: countInput.value }),
    error,
    busy(on) {
      busy = on;
      element.setAttribute("aria-busy", String(on));
      paint();
    },
    paint,
    clear() {
      nameInput.value = "";
      countInput.value = "";
    },
  };
}
