import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "./api.js";
import type { Config } from "./config.js";
import { handleTool } from "./mcp.js";
import { TEAM_NUMBERS_LIMITED } from "./report.js";

const cfg: Config = {
  serverUrl: "https://usage.example.com",
  name: "Ann",
  email: "ann@example.com",
  token: "tok-SECRET-mcp-limited",
  tokenServerUrl: "https://usage.example.com",
  tokenEmail: "ann@example.com",
};

let home: string;
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "teamusage-mcp-limited-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

test("get_team_usage answers the limited text when the server refuses the team's numbers", async () => {
  const fetchStats = vi.fn(async () => {
    throw new ApiError(403, "server responded 403: this team's dashboard is limited to its admins");
  });
  const d = { fetchStats, loadConfig: vi.fn(() => cfg), today: () => "2026-11-18", env: {}, log: vi.fn() };
  expect(await handleTool("get_team_usage", {}, d)).toEqual({ isError: true, text: TEAM_NUMBERS_LIMITED });
});
