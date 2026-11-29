import { spawn } from "node:child_process";
import { UserError } from "./errors.js";

// Opening an address in the default browser: a program started with an argument array, never through a shell.

export const BROWSER_NOT_OPENED =
  "could not open a browser on this machine; run `teamusage dashboard --print` in a terminal and open the link it prints";

/**
 * How long an opener may run before it counts as having opened the address. Where no desktop opener is set up,
 * `xdg-open` runs the browser itself and returns only when the browser closes; one that fails does so at once.
 */
export const OPENER_WINDOW_MS = 3_000;

/** The default browser could not be opened. Its message is fixed and never holds the address. */
export class BrowserError extends UserError {
  constructor() {
    super(BROWSER_NOT_OPENED);
  }
}

/** A started program, as far as opening an address needs it. */
export interface StartedProgram {
  once(event: "error", listener: () => void): unknown;
  once(event: "exit", listener: (code: number | null) => void): unknown;
  /** Lets this program end while the started one still runs. */
  unref(): void;
}

export type StartProgram = (file: string, args: string[]) => StartedProgram;

/** Starts `file` with `args` and no shell, its output ignored. */
const startProgram: StartProgram = (file, args) => spawn(file, args, { stdio: "ignore", windowsHide: true });

/** The program and arguments that open `url` in the default browser on `platform`. */
export function openerFor(platform: NodeJS.Platform, url: string): { file: string; args: string[] } {
  if (platform === "darwin") return { file: "open", args: [url] };
  if (platform === "win32") return { file: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  return { file: "xdg-open", args: [url] };
}

/** True when the opener exits 0 or still runs after the window; false when it fails to start or exits otherwise within it. */
function opened(opener: StartedProgram): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(true), OPENER_WINDOW_MS);
    const settle = (result: boolean) => {
      clearTimeout(timer);
      resolve(result);
    };
    opener.once("error", () => settle(false));
    opener.once("exit", (code) => settle(code === 0));
  });
}

/**
 * Opens `url` in the default browser, without a shell. Throws `BrowserError` when the opener cannot start or exits
 * with an error within the window.
 */
export async function openInBrowser(url: string, platform: NodeJS.Platform = process.platform, start: StartProgram = startProgram): Promise<void> {
  const { file, args } = openerFor(platform, url);
  let opener: StartedProgram;
  try {
    opener = start(file, args);
  } catch {
    throw new BrowserError();
  }
  opener.unref();
  if (!(await opened(opener))) throw new BrowserError();
}
