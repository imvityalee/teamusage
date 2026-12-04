import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makeProjectsDir, owner, removeProjectsDir, SECRETS, writeLog, writeSubagentLog } from "./activity.fixture.js";
import { claudeProjectsDir, findSessionLogs } from "./log-files.js";

let dir: string;
beforeEach(() => {
  dir = makeProjectsDir();
});
afterEach(() => removeProjectsDir(dir));

test("the logs are under the Claude configuration directory, or in the home directory without one", () => {
  expect(claudeProjectsDir({}, "/home/ann")).toBe(path.join("/home/ann", ".claude", "projects"));
  expect(claudeProjectsDir({ CLAUDE_CONFIG_DIR: "/etc/claude" }, "/home/ann")).toBe(path.join("/etc/claude", "projects"));
  expect(claudeProjectsDir({ CLAUDE_CONFIG_DIR: "relative/dir" }, "/home/ann")).toBe(path.join("/home/ann", ".claude", "projects"));
});

test("each session's log is found with its sub-agents' logs, in every project, in a fixed order", () => {
  const b = writeLog(dir, "sess-b", [owner("sess-b", SECRETS.acme)]);
  const a = writeLog(dir, "sess-a", [owner("sess-a", SECRETS.acme)]);
  const other = writeLog(dir, "sess-c", [owner("sess-c", SECRETS.acme)], "-a-later-project");
  const second = writeSubagentLog(dir, "sess-a", "two", []);
  const first = writeSubagentLog(dir, "sess-a", "one", []);
  expect(findSessionLogs(dir)).toEqual([
    { sessionId: "sess-a", main: a, subagents: [first, second] },
    { sessionId: "sess-b", main: b, subagents: [] },
    { sessionId: "sess-c", main: other, subagents: [] },
  ]);
});

test("only .jsonl files count, and a sub-agent's log without its session's log is left out", () => {
  writeSubagentLog(dir, "sess-orphan", "one", []);
  const project = path.join(dir, SECRETS.project);
  writeFileSync(path.join(project, "notes.md"), "x");
  writeFileSync(path.join(project, "sess-orphan", "subagents", "agent-one.meta.json"), "{}");
  mkdirSync(path.join(project, "folder.jsonl"));
  writeFileSync(path.join(dir, "stray.jsonl"), "{}");
  expect(findSessionLogs(dir)).toEqual([]);
});

test("a sub-agents folder holds only its own .jsonl files", () => {
  const main = writeLog(dir, "sess-a", []);
  const sub = writeSubagentLog(dir, "sess-a", "one", []);
  writeFileSync(path.join(path.dirname(sub), "agent-one.meta.json"), "{}");
  mkdirSync(path.join(path.dirname(sub), "nested.jsonl"));
  expect(findSessionLogs(dir)).toEqual([{ sessionId: "sess-a", main, subagents: [sub] }]);
});

test("an empty directory, a missing one and a file in its place give an empty list", () => {
  expect(findSessionLogs(dir)).toEqual([]);
  expect(findSessionLogs(path.join(dir, "missing"))).toEqual([]);
  writeFileSync(path.join(dir, "a-file"), "x");
  expect(findSessionLogs(path.join(dir, "a-file"))).toEqual([]);
});

test("a link is never followed: not a linked log, project folder, session folder or sub-agents folder", () => {
  const outside = mkdtempSync(path.join(tmpdir(), "teamusage-outside-"));
  try {
    const main = writeLog(dir, "sess-a", []);
    const project = path.dirname(main);
    const elsewhere = writeLog(outside, "sess-x", [], "-outside-project");
    const subElsewhere = writeSubagentLog(outside, "sess-x", "one", [], "-outside-project");
    symlinkSync(elsewhere, path.join(project, "sess-linked.jsonl"));
    symlinkSync(path.dirname(elsewhere), path.join(dir, "-linked-project"));
    // The session folder of sess-a is a link to a folder outside that holds sub-agents' logs.
    symlinkSync(path.join(path.dirname(elsewhere), "sess-x"), path.join(project, "sess-a"));
    // The session folder of sess-b is its own; its sub-agents folder is a link, and one log in a real one is a link.
    const b = writeLog(dir, "sess-b", []);
    mkdirSync(path.join(project, "sess-b"));
    symlinkSync(path.dirname(subElsewhere), path.join(project, "sess-b", "subagents"));
    const c = writeLog(dir, "sess-c", []);
    const own = writeSubagentLog(dir, "sess-c", "own", []);
    symlinkSync(subElsewhere, path.join(path.dirname(own), "agent-linked.jsonl"));
    expect(findSessionLogs(dir)).toEqual([
      { sessionId: "sess-a", main, subagents: [] },
      { sessionId: "sess-b", main: b, subagents: [] },
      { sessionId: "sess-c", main: c, subagents: [own] },
    ]);
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});
