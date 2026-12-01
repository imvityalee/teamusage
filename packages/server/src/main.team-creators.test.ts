import { describe, expect, test } from "vitest";
import { parseServerConfig } from "./config.js";
import { fakeGithub, KEY, postFromPage, signIn } from "./hosted.fixture.js";
import { roomy, tempDataDir } from "./main.fixture.js";
import { buildServer, startupLines, type BuiltServer } from "./main.js";

// The beta gate through a real start: the settings come from the environment, read by parseServerConfig.

const LISTED = { id: 990101, login: "lena" };
const OPERATOR = { id: 990102, login: "opal" };
const OTHER = { id: 990103, login: "otto" };
const github = () => fakeGithub({ "code-lena": LISTED, "code-opal": OPERATOR, "code-otto": OTHER });
const good = { name: "Acme", dashboardAccess: "members" };

/** A hosted environment on a fresh data directory with the beta settings `extra`. */
const hostedEnv = (extra: Record<string, string>) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_DATA_DIR: tempDataDir(),
  TEAMUSAGE_PUBLIC_URL: "https://usage.example.org",
  TEAMUSAGE_GITHUB_CLIENT_ID: "github-client-id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "github-secret-value-0123",
  TEAMUSAGE_CODE_KEY: KEY.toString("base64"),
  TEAMUSAGE_OPERATOR_GITHUB_IDS: String(OPERATOR.id),
  ...extra,
});

async function withServer(env: Record<string, string>, use: (s: BuiltServer, lines: string[]) => Promise<void>): Promise<void> {
  const config = parseServerConfig(env, []);
  const s = buildServer(config, { github: github(), measureDisk: roomy });
  try {
    await use(s, startupLines(config, s, 8787));
  } finally {
    s.close();
  }
}

/** The status of creating a team as the GitHub user who signs in with `code`. */
const createAs = async (s: BuiltServer, code: string) =>
  (await postFromPage(s.app, "/api/teams", good, { Cookie: await signIn(s.app, code) }, { origin: "https://usage.example.org" })).status;

describe("a hosted start", () => {
  test("with the list unset refuses an unlisted account, admits the operator, and says operators only", async () => {
    await withServer(hostedEnv({}), async (s, lines) => {
      expect(await createAs(s, "code-otto")).toBe(403);
      expect(await createAs(s, "code-lena")).toBe(403);
      expect(await createAs(s, "code-opal")).toBe(201);
      expect(lines).toContain("team creation: operators only");
    });
  });

  test("with a list admits the listed account and the operator, refuses the rest, and says how many are listed", async () => {
    await withServer(hostedEnv({ TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS: String(LISTED.id) }), async (s, lines) => {
      expect(await createAs(s, "code-lena")).toBe(201);
      expect(await createAs(s, "code-opal")).toBe(201);
      expect(await createAs(s, "code-otto")).toBe(403);
      expect(lines).toContain("team creation: 1 listed GitHub ids and the operators");
      expect(lines.join("\n")).not.toContain(String(LISTED.id));
    });
  });

  test("with a star admits every account and says so", async () => {
    await withServer(hostedEnv({ TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS: "*" }), async (s, lines) => {
      expect(await createAs(s, "code-otto")).toBe(201);
      expect(lines).toContain("team creation: every GitHub account");
    });
  });

  test("gives /api/me the contact of the environment, to an unlisted account only, and never logs it", async () => {
    await withServer(hostedEnv({ TEAMUSAGE_BETA_CONTACT: "owner@example.com" }), async (s, lines) => {
      const me = async (code: string) => (await s.app.request("/api/me", { headers: { Cookie: await signIn(s.app, code) } })).json();
      expect(await me("code-otto")).toMatchObject({ mayCreateTeam: false, betaContact: "owner@example.com" });
      expect(await me("code-opal")).not.toHaveProperty("betaContact");
      expect(lines.join("\n")).not.toContain("owner@example.com");
    });
  });
});

test("a malformed setting stops the start, in hosted mode only", () => {
  expect(() => parseServerConfig(hostedEnv({ TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS: "1,x" }), [])).toThrow("TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS");
  expect(() => parseServerConfig(hostedEnv({ TEAMUSAGE_BETA_CONTACT: "nobody" }), [])).toThrow("TEAMUSAGE_BETA_CONTACT");
});
