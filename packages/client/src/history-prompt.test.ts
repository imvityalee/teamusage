import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { configPath, saveConfig, type Config } from "./config.js";
import { boundConfig } from "./config.fixture.js";
import { HISTORY_PROMPT, historyPromptOnce, shouldAskAboutHistory } from "./history-prompt.js";

let home: string;
beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "teamusage-history-prompt-"));
  vi.stubEnv("XDG_CONFIG_HOME", home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const synced = (extra: Partial<Config> = {}): Config => ({
  ...boundConfig(),
  lastSuccessfulSync: "2026-12-01",
  lastSyncAgents: ["codex"],
  ...extra,
});
const saved = () => JSON.parse(readFileSync(configPath(), "utf8")) as Partial<Config>;

describe("shouldAskAboutHistory", () => {
  test("asks after a send of a machine that uses Codex and not Claude: Claude history is labelled by a sync itself", () => {
    expect(shouldAskAboutHistory(synced({ lastSyncAgents: ["codex"] }))).toBe(true);
    expect(shouldAskAboutHistory(synced({ lastSyncAgents: ["codex", "gemini"] }))).toBe(true);
  });

  test.each([
    ["no config file", null],
    ["no token", synced({ token: undefined })],
    ["never sent", synced({ lastSuccessfulSync: undefined })],
    ["only agents that report no login", synced({ lastSyncAgents: ["gemini", "opencode"] })],
    ["Claude alone", synced({ lastSyncAgents: ["claude"] })],
    ["Claude beside Codex: a yes would also label the Claude days a sync left unlabelled", synced({ lastSyncAgents: ["claude", "codex"] })],
    ["no agents recorded", synced({ lastSyncAgents: undefined })],
    ["history already labelled", synced({ historyLabelled: true })],
    ["already asked", synced({ historyAsked: true })],
  ])("does not ask: %s", (_name, file) => {
    expect(shouldAskAboutHistory(file)).toBe(false);
  });
});

describe("historyPromptOnce", () => {
  test("returns the question once and records that it asked, keeping the rest of the file", () => {
    saveConfig(synced());
    expect(historyPromptOnce()).toBe(HISTORY_PROMPT);
    expect(saved()).toMatchObject({ historyAsked: true, token: "tok-SECRET-bound", lastSuccessfulSync: "2026-12-01" });
    expect(historyPromptOnce()).toBeUndefined();
  });

  test("nothing to ask leaves the file untouched", () => {
    saveConfig(synced({ historyLabelled: true }));
    const before = readFileSync(configPath(), "utf8");
    expect(historyPromptOnce()).toBeUndefined();
    expect(readFileSync(configPath(), "utf8")).toBe(before);
  });

  test("an unreadable config file means no question, never an error", () => {
    mkdirSync(path.dirname(configPath()), { recursive: true });
    writeFileSync(configPath(), "{ not json");
    expect(historyPromptOnce()).toBeUndefined();
  });

  test("the question tells the model to wait for the first answer, ask once and send labelHistory only on a yes", () => {
    expect(HISTORY_PROMPT).toContain("after you have fully answered the user's first request");
    expect(HISTORY_PROMPT).toContain('{"labelHistory": true}');
    expect(HISTORY_PROMPT).toContain("Do not ask again");
    expect(HISTORY_PROMPT).toContain("same account all along");
  });

  test("the question is about the Codex days only", () => {
    expect(HISTORY_PROMPT).toContain("its Codex days before the first send carry no account label");
    expect(HISTORY_PROMPT).not.toContain("Claude");
  });
});
