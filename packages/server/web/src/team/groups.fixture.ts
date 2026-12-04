import { json } from "../site/page.fixture.js";
import type { Group, MemberGroup } from "./groups-api.js";
import type { SeatPrice } from "./prices-api.js";
import type { TeamInfo } from "./api.js";

/** Groups, seat prices and plans of a team for the tests of the groups and seat prices cards and of the members' group choice (tests only). */

export const group = (id: number, name: string, headcount: number | null = null): Group => ({ id, name, headcount, headcountAt: headcount === null ? null : "2026-12-01T09:00:00.000Z" });

export const MOBILE = group(11, "Mobile", 12);
export const BACKEND = group(12, "Backend");

export const groupsReply = (groups: Group[] = [MOBILE, BACKEND], memberGroups: MemberGroup[] = []) => json({ groups, memberGroups });

/** The answer of the seat prices route: the prices set, and the plans the team's usage names. */
export const pricesReply = (prices: SeatPrice[] = [], plans: string[] = ["claude:team_premium", "claude:team_standard"]) => json({ prices, plans });

/** The answers a page of `role` gets for the cards that read groups and prices, in the order of the requests. */
export const groupsAndPricesReplies = (role: TeamInfo["role"]) => [...(role === "owner" ? [pricesReply()] : []), groupsReply()];
