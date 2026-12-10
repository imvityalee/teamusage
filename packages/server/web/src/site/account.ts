import { initials } from "../format.js";

/**
 * The account in the header of the signed-in pages (`#account`): `#login`, the `#initials` circle and, where the page
 * has it, the `#your-teams` link. Each value is drawn as text.
 */
type Account = { text: string; initials: string | null; teams: boolean } | null;

function draw(doc: Document, account: Account): void {
  const el = (id: string): HTMLElement | null => doc.getElementById(id);
  (el("account") as HTMLElement).hidden = account === null;
  (el("login") as HTMLElement).textContent = account?.text ?? "";
  const circle = el("initials") as HTMLElement;
  circle.textContent = account?.initials ?? "";
  circle.hidden = account?.initials === null;
  const teams = el("your-teams");
  if (teams !== null) teams.hidden = account?.teams !== true;
}

/** A GitHub user's account, `@login` with its initials and "Your teams"; null hides the account. */
export function paintAccount(doc: Document, login: string | null): void {
  draw(doc, login === null ? null : { text: `@${login}`, initials: initials(login.replace(/[-_]+/g, " ")), teams: true });
}

/** A member's session, which has no GitHub account: `text` says how they signed in, with no initials and no "Your teams". */
export function paintAgentAccount(doc: Document, text: string): void {
  draw(doc, { text, initials: null, teams: false });
}
