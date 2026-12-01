// Tests for the rules of check-deploy.mjs on how the service is deployed: only scripts/fly-deploy.sh deploys, and its
// `fly deploy` line carries both flags that keep the bill down. Run with: node --test scripts/check-deploy.deploy.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCopy, checkWith, expectFailure, replaced } from "./check-deploy.fixture.mjs";

const OPERATIONS = "OPERATIONS.md";
const SCRIPT = "scripts/fly-deploy.sh";

/** OPERATIONS.md with `line` added as a line of its own after the first line. */
const withLine = (line) => checkCopy(OPERATIONS, (s) => replaced(s, "\n", `\n${line}\n`));

test("OPERATIONS.md with a fly deploy command line", () =>
  expectFailure(
    withLine("fly deploy -a teamusage --ha=false"),
    /OPERATIONS\.md: "fly deploy -a teamusage --ha=false" is a deploy command; deploys go through scripts\/fly-deploy\.sh/,
  ));

test("OPERATIONS.md with a fly deploy after another command on its line", () =>
  expectFailure(
    withLine("cd /path/to/teamusage && fly deploy"),
    /OPERATIONS\.md: "cd \/path\/to\/teamusage && fly deploy" is a deploy command; deploys go through scripts\/fly-deploy\.sh/,
  ));

test("OPERATIONS.md that mentions fly deploy in a sentence", () =>
  assert.deepEqual(withLine("Never run `fly deploy` by hand."), []));

test("OPERATIONS.md that does not name the deploy script", () =>
  expectFailure(checkWith(OPERATIONS, /scripts\/fly-deploy\.sh/g, "the script"), /OPERATIONS\.md: must name scripts\/fly-deploy\.sh/));

test("a deploy script that may create a second machine", () =>
  expectFailure(
    checkWith(SCRIPT, " --ha=false", ""),
    /scripts\/fly-deploy\.sh: its fly deploy line must carry --ha=false, which keeps Fly from creating a second machine/,
  ));

test("a deploy script that builds on Fly's builder", () =>
  expectFailure(
    checkWith(SCRIPT, " --local-only", ""),
    /scripts\/fly-deploy\.sh: its fly deploy line must carry --local-only, which keeps Fly from creating a builder app/,
  ));

test("a deploy script without a fly deploy line", () =>
  expectFailure(checkWith(SCRIPT, /^fly deploy.*$/m, "true"), /scripts\/fly-deploy\.sh: must hold a fly deploy line/));

test("OPERATIONS.md with a flyctl deploy command line", () =>
  expectFailure(withLine("flyctl deploy"), /OPERATIONS\.md: "flyctl deploy" is a deploy command/));

test("OPERATIONS.md with a deploy command after a shell prompt", () =>
  expectFailure(withLine("$ fly deploy -a teamusage"), /OPERATIONS\.md: "\$ fly deploy -a teamusage" is a deploy command/));

test("OPERATIONS.md with fly scale count, which adds a machine", () =>
  expectFailure(withLine("fly scale count 2 -a teamusage"), /OPERATIONS\.md: "fly scale count 2 -a teamusage" adds machines; the one machine comes from fly\.toml/));

test("a second deploy line in the script without the flags", () =>
  expectFailure(
    checkCopy(SCRIPT, (s) => `${s}flyctl deploy -a teamusage\n`),
    /scripts\/fly-deploy\.sh: its fly deploy line must carry --ha=false, which keeps Fly from creating a second machine/,
  ));
