import { expect, test, vi } from "vitest";
import { ApiError } from "./api.js";
import type { Config } from "./config.js";
import { loadReport, TEAM_NUMBERS_LIMITED, TeamNumbersLimited, type ReportDeps } from "./report.js";

const cfg: Config = {
  serverUrl: "https://usage.example.com",
  name: "Ann",
  email: "ann@example.com",
  token: "tok-SECRET-limited",
  tokenServerUrl: "https://usage.example.com",
  tokenEmail: "ann@example.com",
};
const SERVER_TEXT = "server responded 403: this team's dashboard is limited to its admins; update teamusage to see your own numbers here";

const refusing = (error: Error): ReportDeps => ({
  env: {},
  today: () => "2026-11-18",
  fetchStats: vi.fn(async () => {
    throw error;
  }),
  loadConfig: () => cfg,
});

test("a 403 on the team's numbers is TeamNumbersLimited, with the one fixed text", async () => {
  const failure = await loadReport(undefined, "1m", refusing(new ApiError(403, SERVER_TEXT))).catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(TeamNumbersLimited);
  expect((failure as Error).message).toBe(TEAM_NUMBERS_LIMITED);
});

test.each([401, 404, 500])("a %i on the team's numbers is thrown as it is", async (status) => {
  const original = new ApiError(status, `server responded ${status}`);
  await expect(loadReport(undefined, "1m", refusing(original))).rejects.toBe(original);
});

test("a 403 on the member's own numbers is thrown as it is", async () => {
  const original = new ApiError(403, SERVER_TEXT);
  await expect(loadReport("me", "1m", refusing(original))).rejects.toBe(original);
});
