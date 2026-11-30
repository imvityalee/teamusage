import { ApiError, requestDashboardLink, unexpectedResponse } from "./api.js";
import { openInBrowser } from "./browser.js";
import { assertTokenBound, loadTokenConfig } from "./config.js";
import { SyncError, UserError } from "./errors.js";

// A member's one-time sign-in link to the team dashboard: asked for by this machine, opened on the configured server.
// The link signs a browser in, so it is in no error and no log.

export const DASHBOARD_ADMINS_ONLY =
  "this team's dashboard is open only to its owner, admins and viewers; your own numbers are available with `teamusage stats`";
export const NO_DASHBOARD_LINKS =
  "this server has no dashboard links; it is older than teamusage 0.4.0, so open its address in a browser and sign in with the invite code";

const LINK_PATH = /^\/open#[a-f0-9]{64}$/;
const MAX_LINK_SECONDS = 3_600;

export interface DashboardDeps {
  env: NodeJS.ProcessEnv;
  loadConfig: typeof loadTokenConfig;
  requestLink: typeof requestDashboardLink;
  open: (url: string) => Promise<void>;
}

export const dashboardDefaults = (): DashboardDeps => ({
  env: process.env,
  loadConfig: loadTokenConfig,
  requestLink: requestDashboardLink,
  open: (url) => openInBrowser(url),
});

const isLinkLifetime = (seconds: number) => Number.isInteger(seconds) && seconds >= 1 && seconds <= MAX_LINK_SECONDS;

/** The server's refusal as the message that says what to do next; any other failure as it is. */
function refusal(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  if (error.status === 401) return new SyncError("tokenRejected");
  if (error.status === 403) return new UserError(DASHBOARD_ADMINS_ONLY);
  if (error.status === 404) return new UserError(NO_DASHBOARD_LINKS);
  return error;
}

/** The link for this machine: the configured server's address followed by the path the server gave. Throws a UserError that says what to do for every refusal. */
export async function dashboardLink(deps: DashboardDeps): Promise<{ url: string; serverUrl: string; expiresIn: number }> {
  const cfg = deps.loadConfig(deps.env);
  if (!cfg || !cfg.token) throw new SyncError("notSetUp");
  assertTokenBound(cfg);
  const { path, expiresIn } = await deps.requestLink(cfg.serverUrl, cfg.token).catch((error: unknown) => {
    throw refusal(error);
  });
  if (!LINK_PATH.test(path) || !isLinkLifetime(expiresIn)) throw unexpectedResponse();
  return { url: `${cfg.serverUrl}${path}`, serverUrl: cfg.serverUrl, expiresIn };
}

/** Opens the link in the browser; returns the server it was opened on and the seconds the link worked for, never the link. */
export async function openDashboard(deps: DashboardDeps): Promise<{ serverUrl: string; expiresIn: number }> {
  const { url, serverUrl, expiresIn } = await dashboardLink(deps);
  await deps.open(url);
  return { serverUrl, expiresIn };
}
