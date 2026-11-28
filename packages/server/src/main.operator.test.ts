import { describe, expect, test } from "vitest";
import { goodReg } from "./app.fixture.js";
import { parseServerConfig } from "./config.js";
import { fakeGithub, finishSignIn, KEY, signIn } from "./hosted.fixture.js";
import { roomy, tempDataDir } from "./main.fixture.js";
import { buildServer, startupLines, type BuiltServer } from "./main.js";

// The operator's list through a real start: the ids come from the environment, read by parseServerConfig.

const LIST = "/api/operator/teams";
/** The operator's GitHub id, and another GitHub user's; neither equals a row id of these databases. */
const OPERATOR = { id: 990001, login: "opal" };
const OTHER = { id: 990002, login: "otto" };
const github = () => fakeGithub({ "code-opal": OPERATOR, "code-otto": OTHER });

/** A hosted environment on a fresh data directory, with `TEAMUSAGE_OPERATOR_GITHUB_IDS` set to `ids` unless it is undefined. */
const hostedEnv = (ids: string | undefined) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_DATA_DIR: tempDataDir(),
  TEAMUSAGE_PUBLIC_URL: "https://usage.example.org",
  TEAMUSAGE_GITHUB_CLIENT_ID: "github-client-id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "github-secret-value-0123",
  TEAMUSAGE_CODE_KEY: KEY.toString("base64"),
  ...(ids === undefined ? {} : { TEAMUSAGE_OPERATOR_GITHUB_IDS: ids }),
});

/** Starts a server from `env` and runs `use` on it; closes it after. */
async function withServer(env: Record<string, string>, use: (s: BuiltServer, lines: string[]) => Promise<void>): Promise<void> {
  const config = parseServerConfig(env, []);
  const s = buildServer(config, { github: github(), measureDisk: roomy });
  try {
    await use(s, startupLines(config, s, 8787));
  } finally {
    s.close();
  }
}

/** The status of the list for the GitHub user who signs in with `code`. */
const statusFor = async (s: BuiltServer, code: string) => (await s.app.request(LIST, { headers: { Cookie: await signIn(s.app, code) } })).status;

describe("a hosted start", () => {
  test("with TEAMUSAGE_OPERATOR_GITHUB_IDS opens the list to that id only and says how many ids are set", async () => {
    await withServer(hostedEnv(String(OPERATOR.id)), async (s, lines) => {
      expect(await statusFor(s, "code-opal")).toBe(200);
      expect(await statusFor(s, "code-otto")).toBe(404);
      expect(lines).toContain("operator page: /operator opens for the GitHub ids of TEAMUSAGE_OPERATOR_GITHUB_IDS (1 set)");
      expect(lines.join("\n")).not.toContain(String(OPERATOR.id));
    });
  });

  test("with two ids set, the line counts both", async () => {
    await withServer(hostedEnv(`${OPERATOR.id}, ${OTHER.id}`), async (s, lines) => {
      expect(await statusFor(s, "code-otto")).toBe(200);
      expect(lines).toContain("operator page: /operator opens for the GitHub ids of TEAMUSAGE_OPERATOR_GITHUB_IDS (2 set)");
    });
  });

  test("without TEAMUSAGE_OPERATOR_GITHUB_IDS opens the list to nobody and says so", async () => {
    await withServer(hostedEnv(undefined), async (s, lines) => {
      expect(await statusFor(s, "code-opal")).toBe(404);
      expect(await statusFor(s, "code-otto")).toBe(404);
      expect(lines).toContain("operator page: nobody may open it (TEAMUSAGE_OPERATOR_GITHUB_IDS is not set)");
    });
  });

  test("a sign-in started for the operator page comes back to it; an unknown landing still comes back to /teams", async () => {
    await withServer(hostedEnv(String(OPERATOR.id)), async (s) => {
      expect((await finishSignIn(s.app, "/auth/github/start?to=operator", "code-opal")).headers.get("location")).toBe("/operator");
      expect((await finishSignIn(s.app, "/auth/github/start?to=nowhere", "code-opal")).headers.get("location")).toBe("/teams");
    });
  });
});

describe("a self-hosted start", () => {
  test("answers 404 not found to every caller of the list and logs no operator line", async () => {
    const env = { TEAMUSAGE_DATA_DIR: tempDataDir(), TEAMUSAGE_OPERATOR_GITHUB_IDS: String(OPERATOR.id) };
    await withServer(env, async (s, lines) => {
      const code = s.inviteCode!();
      const joined = await s.app.request("/api/register", { method: "POST", body: JSON.stringify(goodReg({ inviteCode: code })), headers: { "Content-Type": "application/json" } });
      const { token } = (await joined.json()) as { token: string };
      const callers: Record<string, string>[] = [{}, { Authorization: `Bearer ${token}` }, { Cookie: `tu_session=${"f".repeat(64)}` }];
      for (const headers of callers) {
        const res = await s.app.request(LIST, { headers });
        expect(res.status).toBe(404);
        expect(await res.json()).toEqual({ error: "not found" });
      }
      expect(lines.join("\n")).not.toContain("operator page");
    });
  });
});
