#!/usr/bin/env node
// Checks that fly.toml, the image and the hosted start script agree with the code and with the privacy page: the
// public address, the mode, the port, the data directory, machines that never stop, the region and the retention the
// page names, no secret or account id in fly.toml, and what costs money: one machine of one size, one volume of one
// size, and one deploy command that keeps Fly from adding a machine or a builder. Prints one line per failure and exits 1 on any.
// Usage: node scripts/check-deploy.mjs [repo-root]   (default: the repository this script lives in)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deployContext } from "./check-deploy.context.mjs";
import { checkCost } from "./check-deploy.cost.mjs";
import { checkDeployCommand } from "./check-deploy.deploy.mjs";
import { checkFlySettings } from "./check-deploy.fly.mjs";
import { checkImage } from "./check-deploy.image.mjs";
import { checkPrivacyFacts } from "./check-deploy.privacy.mjs";

export { DEPLOY_FILES } from "./check-deploy.context.mjs";

export function checkDeploy(root) {
  const context = deployContext(root);
  checkFlySettings(context);
  checkCost(context);
  checkDeployCommand(context);
  checkImage(context);
  checkPrivacyFacts(context);
  return context.failures;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const failures = checkDeploy(root);
  for (const f of failures) process.stdout.write(`check-deploy: ${f}\n`);
  if (failures.length > 0) process.exit(1);
  process.stdout.write("check-deploy: ok\n");
}
