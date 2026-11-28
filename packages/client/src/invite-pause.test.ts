import { readFileSync, statSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { configFile } from "./config.js";
import { clearInvitePause, inviteRefusedLately, noteInviteRefused } from "./invite-pause.js";
import { makeConfigHome, removeConfigHome } from "./sync.fixture.js";

const SERVER = "https://usage.test";
const CODE = "an-old-code-0000";
const at = (time: string): Date => new Date(`2026-11-18T${time}Z`);
const pauseFile = () => configFile("invite-refused.json");

let home: string;
beforeEach(() => {
  home = makeConfigHome();
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

test("a refusal noted at 12:00 holds until the hour is full: lately at 12:59:59, not at 13:00:00", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  expect(inviteRefusedLately(SERVER, CODE, at("12:00:00"))).toBe(true);
  expect(inviteRefusedLately(SERVER, CODE, at("12:59:59"))).toBe(true);
});

test("the hour is over at 13:00:00", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  expect(inviteRefusedLately(SERVER, CODE, at("13:00:00"))).toBe(false);
  expect(inviteRefusedLately(SERVER, CODE, at("14:00:00"))).toBe(false);
});

test("another code or another server is not refused lately", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  expect(inviteRefusedLately(SERVER, "a-new-code-1111", at("12:30:00"))).toBe(false);
  expect(inviteRefusedLately("https://other.test", CODE, at("12:30:00"))).toBe(false);
});

test("the server and the code are not run together: the same letters split elsewhere are another key", () => {
  noteInviteRefused("https://usage.test", "xcode", at("12:00:00"));
  expect(inviteRefusedLately("https://usage.testx", "code", at("12:30:00"))).toBe(false);
});

test("no file: not refused lately", () => {
  expect(inviteRefusedLately(SERVER, CODE, at("12:00:00"))).toBe(false);
});

test.each([
  ["not JSON", "{not json"],
  ["a list", "[]"],
  ["no time", JSON.stringify({ key: "abc" })],
  ["no key", JSON.stringify({ at: "2026-11-18T12:00:00.000Z" })],
  ["a time that is not a date", JSON.stringify({ at: "yesterday", key: "abc" })],
  ["a key that is not text", JSON.stringify({ at: "2026-11-18T12:00:00.000Z", key: 7 })],
])("a damaged file (%s) is not refused lately", (_name, text) => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  writeFileSync(pauseFile(), text);
  expect(inviteRefusedLately(SERVER, CODE, at("12:30:00"))).toBe(false);
});

test("a time after now is not refused lately: a clock set back does not pause for ever", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  expect(inviteRefusedLately(SERVER, CODE, at("11:59:59"))).toBe(false);
  expect(inviteRefusedLately(SERVER, CODE, at("08:00:00"))).toBe(false);
});

test("the file holds the time and a SHA-256, no part of the code or the server", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  const text = readFileSync(pauseFile(), "utf8");
  const saved = JSON.parse(text) as { at: string; key: string };
  expect(Object.keys(saved).sort()).toEqual(["at", "key"]);
  expect(saved.at).toBe("2026-11-18T12:00:00.000Z");
  expect(saved.key).toMatch(/^[a-f0-9]{64}$/);
  expect(text).not.toContain(CODE);
  expect(text).not.toContain("old-code");
  expect(text).not.toContain("usage.test");
  expect(statSync(pauseFile()).mode & 0o777).toBe(0o600);
});

test("a newer refusal replaces the older one", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  noteInviteRefused(SERVER, CODE, at("13:00:00"));
  expect(inviteRefusedLately(SERVER, CODE, at("13:59:59"))).toBe(true);
});

test("clearing forgets the refusal, and clearing twice does not throw", () => {
  noteInviteRefused(SERVER, CODE, at("12:00:00"));
  clearInvitePause();
  expect(inviteRefusedLately(SERVER, CODE, at("12:01:00"))).toBe(false);
  expect(() => clearInvitePause()).not.toThrow();
});

test("noting never throws when the file cannot be written", () => {
  vi.stubEnv("XDG_CONFIG_HOME", "/dev/null/not-a-directory");
  expect(() => noteInviteRefused(SERVER, CODE, at("12:00:00"))).not.toThrow();
});
