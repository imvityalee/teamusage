import { noon } from "../site/noon.fixture.js";
import type { ApiTeam } from "./rows.js";

/** Teams as the operator's list sends them, for the tests (tests only). Times are noon on a local day, so a day count is the same in every time zone. */

export const TODAY = "2026-11-28";

/** The local day `n` days after 2026-01-01. */
const dayNumber = (n: number): string => {
  const d = new Date(2026, 0, 1 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const hex = (n: number): string => n.toString(16).padStart(16, "0");

/** Team number `n`: created n days into 2026, so a larger n is a newer team; synced today. */
export const team = (n: number, over: Partial<ApiTeam> = {}): ApiTeam => ({
  id: hex(0xa0000 + n),
  name: `Team ${n}`,
  createdAt: noon(dayNumber(n)),
  owner: `owner-${n}`,
  members: n,
  machines: n,
  usageRows: n * 10,
  lastSyncAt: noon(TODAY),
  ...over,
});

export const teamsOf = (count: number): ApiTeam[] => Array.from({ length: count }, (_, i) => team(i + 1));

/** A team whose name, login and counts are as long as the server allows. */
export const worstTeam = (name: string, login: string): ApiTeam =>
  team(7, { name, owner: login, members: 2_000, machines: 20_000, usageRows: 1_000_000 });
