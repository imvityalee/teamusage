// Shared by the tests of check-deploy.mjs: the check run on a temporary copy of the files it reads, one of them changed.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { checkDeploy, DEPLOY_FILES } from "./check-deploy.mjs";
import { replaced, repo } from "./check-plugin.fixture.mjs";

export { expectFailure, replaced, repo } from "./check-plugin.fixture.mjs";

const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** The check's result on a fresh copy of the files it reads, with `file` changed by `edit`. */
export function checkCopy(file, edit) {
  const root = mkdtempSync(path.join(os.tmpdir(), "check-deploy-"));
  temps.push(root);
  for (const rel of DEPLOY_FILES) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    cpSync(path.join(repo, rel), path.join(root, rel));
  }
  const target = path.join(root, file);
  writeFileSync(target, edit(readFileSync(target, "utf8")));
  return checkDeploy(root);
}

/** The check's result on a copy of `file` with its first match of `from` replaced by `to`. */
export const checkWith = (file, from, to) => checkCopy(file, (s) => replaced(s, from, to));

/** The check's result on a copy of fly.toml with its first match of `from` replaced by `to`. */
export const flyWith = (from, to) => checkWith("fly.toml", from, to);
