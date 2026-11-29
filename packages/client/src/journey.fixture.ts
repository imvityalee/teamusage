// Test helper only (not part of the CLI bundle): what the whole-journey tests share. A machine is a configuration
// directory and a terminal whose output is captured; the browser is plain `fetch` with the cookie a session sets.
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import { main, type CliDeps } from "./cli.js";
import { resetSyncThrottle } from "./mcp.js";
import { deps as baseDeps, envFor, makeConfigHome, rec, removeConfigHome } from "./sync.fixture.js";

/** The first moment of every journey: the server's clock and the client's own (`deps` of sync.fixture.ts) agree on the day. */
export const T0 = Date.parse("2026-11-18T12:00:00Z");
/** A run of 64 hexadecimal characters: the shape of a machine token and of a dashboard link's secret. */
export const HEX_RUN = /[a-f0-9]{64}/;
/** The dates the journeys' stats ask the server for: the last month before the journeys' day. */
export const STATS_QUERY = "from=2026-10-20&to=2026-11-18";

/** The server's clock, moved by the test; nothing waits for real. */
export function makeClock() {
  let at = T0;
  return { now: () => at, advance: (ms: number) => void (at += ms) };
}

/** `n` records of the day before the journeys' day, each of a model of its own: 10 tokens and 0.01 USD each. */
export const recent = (n: number) => Array.from({ length: n }, (_, i) => rec(i, { date: "2026-11-17" }));

export type Ran = { code: number; out: string; err: string };

/** What a person's terminal shows: the configuration directory of a machine and the commands run on it. */
export interface Terminal {
  /** Runs `teamusage <args>` and returns the exit code and what it wrote. */
  run(args: string[], deps?: CliDeps): Promise<Ran>;
  /** Moves to another machine: a new, empty configuration directory. */
  newMachine(): void;
}

/** Registers the hooks that give each test a machine, a captured terminal and a clean end; returns the terminal. */
export function useTerminal(): Terminal {
  let homes: string[] = [];
  let out: MockInstance<typeof process.stdout.write>;
  let err: MockInstance<typeof process.stderr.write>;
  const printed = (m: MockInstance<typeof process.stdout.write>) => m.mock.calls.map(([chunk]) => String(chunk)).join("");
  const newMachine = () => void homes.push(makeConfigHome());
  beforeEach(() => {
    newMachine();
    out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetSyncThrottle();
    homes.splice(0).forEach(removeConfigHome);
  });
  return {
    newMachine,
    async run(args, deps = {}) {
      out.mockClear();
      err.mockClear();
      const code = await main(args, deps);
      return { code, out: printed(out), err: printed(err) };
    },
  };
}

/** The browser of a machine: a spy that opens nothing and keeps the addresses it was asked to open. */
export const browser = () => vi.fn(async (_address: string) => {});

/** The dependencies of a command on a set-up machine: its configuration only, 30 records to send, the browser a spy. */
export function machineDeps(url: string, over: CliDeps = {}) {
  return { ...baseDeps(url, { collect: async () => recent(30), env: {} }), open: browser(), ...over };
}

/**
 * The environment of a machine configured by the plugin's settings alone, as the plugin sets it: the server, the person
 * and, when given, the team's code. `email` is the person's, so that two such machines are two people.
 */
export const pluginEnv = (url: string, code?: string, email = "ann@example.com"): NodeJS.ProcessEnv => {
  const { TEAMUSAGE_INVITE_CODE: _unset, ...env } = envFor(url, { TEAMUSAGE_EMAIL: email });
  return code === undefined ? env : { ...env, TEAMUSAGE_INVITE_CODE: code };
};

/** `teamusage setup` of a person with `email` against the server at `url` and its team's `code`; expects it to succeed. */
export async function setUp(terminal: Terminal, url: string, code: string, email = "ann@example.com", over: CliDeps = {}): Promise<Ran> {
  const args = ["setup", "--server", url, "--invite", code, "--name", "Ann", "--email", email, "--no-codex"];
  const ran = await terminal.run(args, machineDeps(url, over));
  expect(ran.code).toBe(0);
  return ran;
}

/**
 * A machine set up by the plugin alone: `sync` registers it with the server, code, name and email in the environment
 * only, as the plugin's hooks run it. Then, with an empty environment as in a terminal of its own, `dashboard --print`
 * writes a link to that server and `stats` reads the member's numbers. The link is checked, never shown.
 */
export async function expectReadsWithTheTokenAlone(terminal: Terminal, url: string, code: string): Promise<void> {
  expect((await terminal.run(["sync"], machineDeps(url, { env: pluginEnv(url, code) }))).code).toBe(0);
  const printed = await terminal.run(["dashboard", "--print"], machineDeps(url, { env: {} }));
  expect(printed.code).toBe(0);
  expect(printed.out.startsWith(`${url}/open#`)).toBe(true);
  const stats = await terminal.run(["stats"], machineDeps(url, { env: {} }));
  expect(stats.code).toBe(0);
  expect(stats.out).toContain("Your usage, 2026-10-20 to 2026-11-18");
}

/** The secret of a dashboard link, which the client puts after `#` so that it never travels in a request line. */
export const secretOf = (link: string): string => new URL(link).hash.slice(1);

/** A browser opening the link's page as the server's own page does: its one request, which signs the browser in. */
export const openInBrowser = (url: string, origin: string, link: string): Promise<Response> =>
  fetch(`${url}/api/dashboard-link/open`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ token: secretOf(link) }),
  });

/** The session cookie a response sets; "" when it sets none. */
export const sessionOf = (res: Response): string => /tu_session=[^;]+/.exec(res.headers.get("set-cookie") ?? "")?.[0] ?? "";

/** A browser holding `cookie` asking for the team's statistics. */
export const readTeam = (url: string, cookie: string): Promise<Response> => fetch(`${url}/api/stats?${STATS_QUERY}`, { headers: { Cookie: cookie } });
