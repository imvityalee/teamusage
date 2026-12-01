import type { Lang } from "../lang.js";
import type { translator } from "../site/i18n.js";
import { mayCreate, type GithubUser } from "../site/session.js";
import type { TeamsKey } from "./strings.js";

/** The waiting view: what a GitHub account sees in place of the form while the server does not let it create a team. */

type T = ReturnType<typeof translator<TeamsKey>>;
type Deps = { doc: Document; t: T; lang(): Lang };

/** `mailto:` the contact with a subject and a body; every part goes through `encodeURIComponent`, so none can add a header or a recipient. */
function mailTo(contact: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(contact)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function waitingView({ doc, t, lang }: Deps): { paint(user: GithubUser | null): void } {
  const byId = <E extends HTMLElement>(id: string) => doc.getElementById(id) as E;
  const who = byId("waiting-who");
  const text = byId("waiting-text");
  const actions = byId("waiting-actions");
  const write = byId<HTMLAnchorElement>("waiting-write");
  const address = byId("waiting-address");
  const back = byId("waiting-back");

  /**
   * Draws the view for a GitHub user who may not create a team; with no user (after sign-out) it empties it, the link's address
   * included, so nothing of the person stays in the document. One who may create is left alone (the view is not shown).
   * Everything is drawn as text; the link's address is the one property set.
   */
  function paint(user: GithubUser | null): void {
    if (user !== null && mayCreate(user)) return;
    const contact = user?.betaContact ?? null;
    who.textContent = user === null ? "" : t(lang(), "signedInAs", { login: user.login });
    text.textContent = t(lang(), contact === null ? "waitingTextNoContact" : "waitingText");
    actions.hidden = contact === null;
    address.hidden = contact === null;
    address.textContent = contact ?? "";
    if (user === null || contact === null) write.removeAttribute("href");
    else write.href = mailTo(contact, t(lang(), "mailSubject", { login: user.login }), t(lang(), "mailBody", { login: user.login, id: user.githubId }));
    back.hidden = (user?.teams.length ?? 0) === 0;
  }
  return { paint };
}
