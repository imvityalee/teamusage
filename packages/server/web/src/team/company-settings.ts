import { h } from "../dom.js";
import { uniqueId } from "../site/dialog.js";
import type { ApiResult } from "../site/http.js";
import { isTeamInfo, patchTeam, type TeamChanges, type TeamInfo } from "./api.js";
import type { Card, TeamContext } from "./card.js";
import { failureText } from "./failure.js";
import { tt, type TeamKey } from "./strings.js";

/** The owner's two settings for the company page, in the dashboard access card: who sees stages by name, and which accounts count. */

type Field = "stageNames" | "scoreAccounts";
type Value<F extends Field> = NonNullable<TeamInfo[F]>;

/** What the hosted server stores for a team that never chose (`src/db.ts`). */
const DEFAULTS = { stageNames: "admins", scoreAccounts: "all" } as const;

type Setting<F extends Field> = {
  field: F;
  title: TeamKey;
  /** Each choice's button, and the sentence of what it does while it is the chosen one. */
  choices: { value: Value<F>; name: TeamKey; text: TeamKey }[];
};

const NAMES: Setting<"stageNames"> = {
  field: "stageNames",
  title: "namesTitle",
  choices: [
    { value: "admins", name: "namesAdmins", text: "namesAdminsText" },
    { value: "members", name: "namesMembers", text: "namesMembersText" },
  ],
};

const SCORE: Setting<"scoreAccounts"> = {
  field: "scoreAccounts",
  title: "scoreTitle",
  choices: [
    { value: "all", name: "scoreAll", text: "scoreAllText" },
    { value: "company", name: "scoreCompany", text: "scoreCompanyText" },
  ],
};

/** One setting: a heading, a two-button choice, the sentence of the chosen one and, in place, what a refused save says. */
function setting<F extends Field>(ctx: TeamContext, s: Setting<F>): Card {
  const { doc } = ctx;
  const id = uniqueId(`setting-${s.field}`);
  const title = h(doc, "h3", { id: `${id}-title`, class: "setting-title" });
  const buttons = s.choices.map(({ value }) => h(doc, "button", { type: "button", "data-value": value }) as HTMLButtonElement);
  const group = h(doc, "div", { class: "seg", role: "group", "aria-labelledby": title.id }, ...buttons);
  const text = h(doc, "p", { class: "card-note" });
  const problem = h(doc, "p", { class: "notice warn", role: "alert", hidden: "" });
  const element = h(doc, "div", { class: "setting", "data-setting": s.field }, title, group, text, problem);
  let saving = false;
  /** The answer of the last save that did not work; it is said in place until a save works. */
  let failed: ApiResult<unknown> | null = null;

  const current = (): Value<F> => (ctx.team()[s.field] ?? DEFAULTS[s.field]) as Value<F>;

  function paint(): void {
    const lang = ctx.lang();
    title.textContent = tt(lang, s.title);
    s.choices.forEach((choice, n) => {
      const button = buttons[n] as HTMLButtonElement;
      button.textContent = tt(lang, choice.name);
      button.setAttribute("aria-pressed", String(choice.value === current()));
    });
    problem.hidden = failed === null;
    problem.textContent = failed === null ? "" : failureText(lang, failed);
    text.textContent = tt(lang, (s.choices.find((c) => c.value === current()) ?? (s.choices[0] as (typeof s.choices)[number])).text);
  }

  /** Saves `value`; the buttons stay enabled, so focus stays, and a second press while one is out does nothing. */
  async function choose(value: Value<F>): Promise<void> {
    if (saving || value === current()) return;
    saving = true;
    group.setAttribute("aria-busy", "true");
    const result = await patchTeam(ctx.team().id, { [s.field]: value } as TeamChanges);
    saving = false;
    group.removeAttribute("aria-busy");
    if (result.kind === "unauthorized") return ctx.signedOut();
    if (result.kind === "ok" && isTeamInfo(result.value?.team)) {
      failed = null;
      return ctx.update(result.value.team);
    }
    failed = result;
    paint();
  }

  buttons.forEach((button, n) => button.addEventListener("click", () => void choose((s.choices[n] as (typeof s.choices)[number]).value)));
  paint();
  return { element, paint };
}

/** Both settings in one block, which the access card shows to the owner only. */
export function companySettings(ctx: TeamContext): Card {
  const parts = [setting(ctx, NAMES), setting(ctx, SCORE)];
  return { element: h(ctx.doc, "div", { id: "company-settings", class: "settings" }, ...parts.map((p) => p.element)), paint: () => parts.forEach((p) => p.paint()) };
}
