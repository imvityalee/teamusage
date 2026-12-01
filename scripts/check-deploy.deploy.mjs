// The rules of check-deploy.mjs on how the service is deployed: only scripts/fly-deploy.sh deploys, so OPERATIONS.md
// holds no `fly deploy` command line and names the script, and the script's own `fly deploy` line carries the two
// flags that keep the bill down. A sentence that mentions `fly deploy` in the middle of a line is not a command line.
import { DEPLOY_SCRIPT, OPERATIONS } from "./check-deploy.context.mjs";

/** The flags the script's `fly deploy` line must carry, and what each one keeps Fly from doing. */
const DEPLOY_FLAGS = [
  { flag: "--ha=false", keeps: "a second machine" },
  { flag: "--local-only", keeps: "a builder app" },
];

/** A command line that deploys: `fly deploy` at the start of a line or after `;`, `&&`, `||` or `|`. */
const DEPLOY_COMMAND = /(^|[;&|]\s*)fly deploy\b/;

/** Fails for each line of OPERATIONS.md that is a deploy command, and unless it names the deploy script. */
function checkOperations({ text, fail }) {
  const operations = text(OPERATIONS);
  for (const line of operations.split("\n").map((l) => l.trim()).filter((l) => DEPLOY_COMMAND.test(l))) {
    fail(`${OPERATIONS}: "${line}" is a deploy command; deploys go through ${DEPLOY_SCRIPT}`);
  }
  if (!operations.includes(DEPLOY_SCRIPT)) fail(`${OPERATIONS}: must name ${DEPLOY_SCRIPT}`);
}

/** Fails unless the script has a `fly deploy` line and it carries each of DEPLOY_FLAGS. */
function checkScript({ text, fail }) {
  const line = /^\s*fly deploy\b.*$/m.exec(text(DEPLOY_SCRIPT))?.[0];
  if (line === undefined) return fail(`${DEPLOY_SCRIPT}: must hold a fly deploy line`);
  for (const { flag, keeps } of DEPLOY_FLAGS.filter(({ flag }) => !` ${line} `.includes(` ${flag} `))) {
    fail(`${DEPLOY_SCRIPT}: its fly deploy line must carry ${flag}, which keeps Fly from creating ${keeps}`);
  }
}

export function checkDeployCommand(c) {
  checkOperations(c);
  checkScript(c);
}
