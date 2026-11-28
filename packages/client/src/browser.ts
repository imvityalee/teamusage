import { UserError } from "./errors.js";
import { runProgram } from "./run.js";

// Opening an address in the default browser: a program started with an argument array, never through a shell.

export const BROWSER_NOT_OPENED =
  "could not open a browser on this machine; run `teamusage dashboard --print` in a terminal and open the link it prints";

/** The default browser could not be opened. Its message is fixed and never holds the address. */
export class BrowserError extends UserError {
  constructor() {
    super(BROWSER_NOT_OPENED);
  }
}

/** The program and arguments that open `url` in the default browser on `platform`. */
export function openerFor(platform: NodeJS.Platform, url: string): { file: string; args: string[] } {
  if (platform === "darwin") return { file: "open", args: [url] };
  if (platform === "win32") return { file: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  return { file: "xdg-open", args: [url] };
}

/** Opens `url` in the default browser, without a shell. Throws `BrowserError` when the program cannot start or exits with an error. */
export async function openInBrowser(url: string, platform: NodeJS.Platform = process.platform, run: typeof runProgram = runProgram): Promise<void> {
  const { file, args } = openerFor(platform, url);
  const exitCode = await run(file, args).then(
    (result) => result.code,
    () => undefined,
  );
  if (exitCode !== 0) throw new BrowserError();
}
