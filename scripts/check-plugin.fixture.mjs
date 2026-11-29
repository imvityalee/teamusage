// Shared by the tests of check-plugin.mjs: a temporary copy of the plugins that a test breaks, and the failure matcher.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { checkPlugin } from "./check-plugin.mjs";

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A fresh copy of the marketplaces, plugins, client package.json and root docs; `edit` breaks it. */
export function copy(edit = () => {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "check-plugin-"));
  temps.push(root);
  for (const dir of [".claude-plugin", "plugin", ".agents", "codex-plugin"]) {
    if (existsSync(path.join(repo, dir))) cpSync(path.join(repo, dir), path.join(root, dir), { recursive: true });
  }
  mkdirSync(path.join(root, "packages/client"), { recursive: true });
  cpSync(path.join(repo, "packages/client/package.json"), path.join(root, "packages/client/package.json"));
  cpSync(path.join(repo, "packages/client/README.md"), path.join(root, "packages/client/README.md"));
  mkdirSync(path.join(root, "packages/shared/src"), { recursive: true });
  cpSync(path.join(repo, "packages/shared/src/hosted.ts"), path.join(root, "packages/shared/src/hosted.ts"));
  for (const doc of ["README.md", "SELF-HOSTING.md"]) cpSync(path.join(repo, doc), path.join(root, doc));
  const file = (rel) => path.join(root, rel);
  const json = (rel, fn) => {
    const data = JSON.parse(readFileSync(file(rel), "utf8"));
    fn(data);
    writeFileSync(file(rel), JSON.stringify(data, null, 2));
  };
  const text = (rel, fn) => writeFileSync(file(rel), fn(readFileSync(file(rel), "utf8")));
  edit({ root, file, json, text });
  return checkPlugin(root);
}

export function expectFailure(failures, pattern) {
  assert.ok(failures.length > 0, "expected at least one failure");
  assert.ok(failures.some((f) => pattern.test(f)), `no failure matched ${pattern}:\n${failures.join("\n")}`);
}

/** `s` with the first match of `from` replaced by `to`; fails the test when nothing matched, so an edit never silently does nothing. */
export function replaced(s, from, to) {
  const result = s.replace(from, to);
  assert.notEqual(result, s, `nothing matched ${from}`);
  return result;
}
