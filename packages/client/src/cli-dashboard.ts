import { parseArgs } from "node:util";
import { dashboardDefaults, dashboardLink, openDashboard, type DashboardDeps } from "./dashboard.js";
import { err, out } from "./output.js";

// `teamusage dashboard`: the team dashboard in the browser, signed in as this machine's member.

/** What a repeated `setup` adds: registering again signed out the browser that this machine's link had signed in. */
export const SIGNED_OUT_AFTER_SETUP =
  "If the team dashboard was open in a browser from this machine, it is signed out now; open it again with `teamusage dashboard`.";

const minutes = (seconds: number) => Math.ceil(seconds / 60);

/** Opens the link, or with --print writes it to stdout alone and opens nothing. Refusals are thrown for `main` to print. */
export async function runDashboard(args: string[], deps: Partial<DashboardDeps>): Promise<number> {
  const { values } = parseArgs({ args, options: { print: { type: "boolean" } }, strict: true, allowPositionals: false });
  const d = { ...dashboardDefaults(), ...deps };
  if (values.print) {
    const { url, expiresIn } = await dashboardLink(d);
    out(`${url}\n`);
    err(`Open this link within ${minutes(expiresIn)} minutes. It signs a browser in as you: do not share it.\n`);
    return 0;
  }
  const { serverUrl, expiresIn } = await openDashboard(d);
  out(`Opened the team dashboard in your browser (${serverUrl}). The link worked once and for ${minutes(expiresIn)} minutes.\n`);
  return 0;
}
