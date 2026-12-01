// Tests for scripts/fly-deploy.sh against a stub `fly` that records its arguments, in a temporary git repository.
// Nothing here reaches Fly, Docker or the network. Run with: node --test scripts/fly-deploy.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { repo } from "./check-plugin.fixture.mjs";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

const STUB_FLY = `#!/bin/sh
echo "$*" >> "$FLY_LOG"
echo "FLY_APP=\${FLY_APP-unset}" >> "$FLY_LOG.env"
if [ "$1 $2" = "config validate" ] && [ -n "\${FLY_VALIDATE_FAILS:-}" ]; then exit 1; fi
`;

/** A committed repository holding the deploy script, a stand-in check (exit status `checkStatus`) and a stub `fly`. */
function fixture(checkStatus = 0, { git: useGit = true } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "fly-deploy-"));
  temps.push(root);
  mkdirSync(path.join(root, "scripts"));
  cpSync(path.join(repo, "scripts/fly-deploy.sh"), path.join(root, "scripts/fly-deploy.sh"));
  writeFileSync(path.join(root, "scripts/check-deploy.mjs"), `process.exit(${checkStatus});\n`);
  writeFileSync(path.join(root, "fly.toml"), 'app = "teamusage"\n');
  const side = mkdtempSync(path.join(os.tmpdir(), "fly-deploy-stub-"));
  temps.push(side);
  const bin = path.join(side, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "fly"), STUB_FLY);
  chmodSync(path.join(bin, "fly"), 0o755);
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: root, stdio: "pipe" });
  if (useGit) {
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "fixture");
  }
  return { root, bin, log: path.join(side, "fly.log") };
}

/** Runs the script from `cwd` (the repository root by default) with the stub first on PATH; the stub's calls are in `calls`. */
function run(f, { args = [], cwd = f.root, env = {} } = {}) {
  const result = spawnSync("sh", [path.join(f.root, "scripts/fly-deploy.sh"), ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, PATH: `${f.bin}:${process.env.PATH}`, FLY_LOG: f.log, ...env },
  });
  const calls = existsSync(f.log) ? readFileSync(f.log, "utf8").trim().split("\n") : [];
  return { status: result.status, stderr: result.stderr, calls };
}

test("a clean tree passes the check, validates fly.toml and deploys with both flags", () => {
  const result = run(fixture());
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, ["config validate -c fly.toml", "deploy -c fly.toml -a teamusage --ha=false --local-only"]);
});

test("a tree with an uncommitted change never reaches fly", () => {
  const f = fixture();
  writeFileSync(path.join(f.root, "fly.toml"), 'app = "other"\n');
  const result = run(f);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fly-deploy: the working tree is not clean/);
  assert.deepEqual(result.calls, []);
});

test("a file that git does not know yet counts as unclean", () => {
  const f = fixture();
  writeFileSync(path.join(f.root, "notes.txt"), "x\n");
  const result = run(f);
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.calls, []);
});

test("a failing check never reaches fly", () => {
  const result = run(fixture(1));
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.calls, []);
});

test("a fly.toml that fly does not accept never reaches fly deploy", () => {
  const result = run(fixture(), { env: { FLY_VALIDATE_FAILS: "1" } });
  assert.notEqual(result.status, 0);
  assert.deepEqual(result.calls, ["config validate -c fly.toml"]);
});

test("an argument is refused and nothing is passed through to fly", () => {
  const result = run(fixture(), { args: ["--ha=true"] });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fly-deploy: takes no arguments/);
  assert.deepEqual(result.calls, []);
});

test("it finds the repository root itself when started from another directory", () => {
  const f = fixture();
  const result = run(f, { cwd: os.tmpdir() });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, ["config validate -c fly.toml", "deploy -c fly.toml -a teamusage --ha=false --local-only"]);
});

test("fly.toml's app is deployed even when FLY_APP names another", () => {
  const f = fixture();
  const result = run(f, { env: { FLY_APP: "another-app" } });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, ["config validate -c fly.toml", "deploy -c fly.toml -a teamusage --ha=false --local-only"]);
  assert.deepEqual(readFileSync(`${f.log}.env`, "utf8").trim().split("\n"), ["FLY_APP=unset", "FLY_APP=unset"]);
});

test("a fly.toml that names no app never reaches fly", () => {
  const f = fixture();
  writeFileSync(path.join(f.root, "fly.toml"), "primary_region = \"fra\"\n");
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-am", "no app"], { cwd: f.root });
  const result = run(f);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fly-deploy: fly\.toml names no app/);
  assert.deepEqual(result.calls, []);
});

test("a directory where git fails is not taken for a clean tree", () => {
  const result = run(fixture(0, { git: false }));
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /fly-deploy: git could not read the working tree/);
  assert.deepEqual(result.calls, []);
});

test("a second unindented app line, under [processes], does not become part of the app's name", () => {
  const f = fixture();
  writeFileSync(path.join(f.root, "fly.toml"), 'app = "teamusage"\n[processes]\napp = "/app/start.sh"\n');
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-am", "second app line"], { cwd: f.root });
  const result = run(f);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, ["config validate -c fly.toml", "deploy -c fly.toml -a teamusage --ha=false --local-only"]);
});
