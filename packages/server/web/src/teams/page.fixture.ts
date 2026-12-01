import { bootPage, json, type Page, type Reply } from "../site/page.fixture.js";

/** Opens `/teams<suffix>` (a query and a fragment) and answers each request with the next reply (tests only). */
export const boot = (suffix: string, ...replies: Reply[]): Promise<Page> =>
  bootPage({ url: `/teams${suffix}`, html: "teams.html", load: () => import("./main.js") }, replies);

export const UNLISTED_LOGIN = "acme-admin";
export const UNLISTED_GITHUB_ID = 9_104_227;
export const BETA_CONTACT = "owner@example.com";

/** `/api/me` for a GitHub account the server will not let create a team (the contact is an example.com address). */
export const unlistedResponse = (teams: { id: string; name: string; role: "owner" | "admin" | "viewer" }[], over: { login?: string; contact?: string | null } = {}) =>
  json({
    kind: "user",
    githubId: UNLISTED_GITHUB_ID,
    login: over.login ?? UNLISTED_LOGIN,
    teams: teams.map((t) => ({ ...t, dashboardAccess: "members" })),
    mayCreateTeam: false,
    betaContact: over.contact === undefined ? BETA_CONTACT : over.contact,
  });
