import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { HOSTED_SERVER_URL } from "@teamusage/shared";
import { main } from "./cli.js";
import { saveConfig } from "./config.js";
import { askedFor, standInForHostedService } from "./default-server.fixture.js";
import { INVITE, deps as baseDeps } from "./sync.fixture.js";

const asked = vi.hoisted(() => ({ questions: [] as string[] }));
vi.mock("node:readline/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:readline/promises")>();
  return {
    ...real,
    createInterface: () => ({ question: async (q: string) => (asked.questions.push(q), ""), close: () => undefined }),
  };
});

const SETUP_ARGS = ["--invite", INVITE, "--name", "Ann", "--email", "ann@example.com"];

let home: string;
let spy: MockInstance<typeof fetch>;
let out: MockInstance<typeof process.stdout.write>;
const printed = () => out.mock.calls.map(([c]) => String(c)).join("");
/** The sync's own dependencies, with an environment that has no address. */
const deps = (interactive: boolean) => ({ ...baseDeps(HOSTED_SERVER_URL, { env: {} }), interactive });

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "teamusage-cli-default-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
  asked.questions = [];
  spy = standInForHostedService();
  out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

test("setup without --server and without a terminal registers with the default address", async () => {
  expect(await main(["setup", "--no-codex", ...SETUP_ARGS], deps(false))).toBe(0);
  expect(askedFor(spy)[0]).toBe(`${HOSTED_SERVER_URL}/api/register`);
  expect(printed()).toContain(`with ${HOSTED_SERVER_URL}.`);
});

test("setup at a terminal offers the default address in the prompt, and an empty answer takes it", async () => {
  expect(await main(["setup", "--no-codex", ...SETUP_ARGS], deps(true))).toBe(0);
  expect(asked.questions[0]).toBe(`Server URL [${HOSTED_SERVER_URL}]: `);
  expect(askedFor(spy)[0]).toBe(`${HOSTED_SERVER_URL}/api/register`);
});

test("status says that the address is the default, and where it is not, says nothing of it", async () => {
  saveConfig({ serverUrl: "", name: "Ann", email: "ann@example.com" });
  await main(["status"], deps(false));
  expect(printed()).toMatch(new RegExp(`Server: +${HOSTED_SERVER_URL} \\(default, reachable\\)\\n`));
  out.mockClear();
  saveConfig({ serverUrl: "https://usage.example.com", name: "Ann", email: "ann@example.com" });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
  await main(["status"], deps(false));
  expect(printed()).toMatch(/Server: +https:\/\/usage\.example\.com \(reachable\)\n/);
});
