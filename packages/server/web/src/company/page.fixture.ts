import { vi } from "vitest";
import { noon } from "../site/noon.fixture.js";
import { bootPage, json, type Page, type Reply } from "../site/page.fixture.js";
import { TO } from "./company.fixture.js";

/** Opens `/company` in happy-dom for the page's tests (tests only). */

export const T = "5a5a5a5a5a5a5a5a";

/** The page's clock reads noon of the fixture's day, so no test of the page depends on the day it runs. `page.close()` puts the real clock back. */
const onFixtureDay = (): void => {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: new Date(noon(TO)) });
};

export const bootAt = (suffix: string, ...replies: Reply[]): Promise<Page> =>
  bootPage({ url: `/company${suffix}`, html: "company.html", load: () => import("./main.js"), prepare: onFixtureDay }, replies);

/** `/api/me` of a GitHub user who holds `role` in the team. */
export const asUser = (role: "owner" | "admin" | "viewer", name = "Acme Engineering") =>
  json({ kind: "user", githubId: 9, login: "acme-admin", teams: [{ id: T, name, role, dashboardAccess: "members" }] });

/** `/api/me` of a member of the team. */
export const asMember = (name = "Acme Engineering") => json({ kind: "member", team: { id: T, name }, memberId: 4 });

/** Opens `/company?team=T` with the session's answer, then the company's. */
export const bootCompany = (session: Reply, company: Reply, search = ""): Promise<Page> => bootAt(`?team=${T}${search}`, session, company);

export const visible = (page: Page, sel: string): boolean => page.$(sel) !== null && !page.$(sel).hidden;
