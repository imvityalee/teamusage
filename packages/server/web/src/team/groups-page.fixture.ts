import { json, user, type Page, type Reply } from "../site/page.fixture.js";
import type { TeamInfo } from "./api.js";
import { companyReply, groupsReply, pricesReply } from "./groups.fixture.js";
import { membersReply } from "./members-card.fixture.js";
import { team as someMembers } from "./members.fixture.js";
import { bootAt, LOGIN, T, teamReply, typeInto } from "./page.fixture.js";
import { listReplies } from "./roles.fixture.js";

/** The team page opened with the answers of the cards that read groups and seat prices given by the test (tests only). */

export type Loads = { groups?: Reply; prices?: Reply; company?: Reply; members?: Reply };

/** Opens `/team` for someone of `team`'s role: `loads` answer what the cards read, `later` the requests the test makes after. */
export function bootManaged(team: TeamInfo, loads: Loads = {}, ...later: Reply[]): Promise<Page> {
  const seats = team.role === "owner" ? [loads.prices ?? pricesReply(), loads.company ?? companyReply()] : [];
  return bootAt(`?team=${T}`, user([team], LOGIN), teamReply(team), ...listReplies(team.role), ...seats, loads.groups ?? groupsReply(), loads.members ?? membersReply(someMembers(3, 1)), ...later);
}

export const refusal = (status: number, error: string) => json({ error }, status);

/** The text of the elements `sel` names, in order. */
export const textsOf = (page: Page, sel: string): string[] => [...page.doc.querySelectorAll(sel)].map((el) => el.textContent ?? "");

/** Types into the `n`th input of a form of the page. */
export function fill(page: Page, form: string, n: number, value: string): void {
  typeInto(page, page.doc.querySelectorAll<HTMLInputElement>(`${form} input`)[n] as HTMLInputElement, value);
}

/** The body of request number `n` the page sent, as an object. */
export const bodyOf = (page: Page, n: number): unknown => JSON.parse(String(page.calls[n]?.init.body));
