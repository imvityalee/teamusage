// The rules of check-deploy.mjs on how the service is deployed: only scripts/fly-deploy.sh deploys, so OPERATIONS.md
// holds no `fly deploy` or `fly scale count` command line and names the script, and each `fly deploy` line of the script
// carries the two flags that keep the bill down. A sentence that mentions `fly deploy` in the middle of a line is not a command line.
import { DEPLOY_SCRIPT, OPERATIONS } from "./check-deploy.context.mjs";

/** The flags the script's `fly deploy` line must carry, and what each one keeps Fly from doing. */
const DEPLOY_FLAGS = [
  { flag: "--ha=false", keeps: "a second machine" },
  { flag: "--local-only", keeps: "a builder app" },
];

/** A command line of `fly <words>`, also written `flyctl`: at the start of a line, after a `$ ` prompt, or after `;`, `&&`, `||` or `|`. */
const flyCommand = (words) => new RegExp(`(^|[;&|]\\s*)(\\$\\s+)?fly(ctl)?\\s+${words}\\b`);
const DEPLOY_COMMAND = flyCommand("deploy");
const SCALE_COMMAND = flyCommand("scale\\s+count");

/** Fails for each line of OPERATIONS.md that deploys or sets the machine count, and unless it names the deploy script. */
function checkOperations({ text, fail }) {
  const operations = text(OPERATIONS);
  for (const line of operations.split("\n").map((l) => l.trim())) {
    if (DEPLOY_COMMAND.test(line)) fail(`${OPERATIONS}: "${line}" is a deploy command; deploys go through ${DEPLOY_SCRIPT}`);
    if (SCALE_COMMAND.test(line)) fail(`${OPERATIONS}: "${line}" adds machines; the one machine comes from fly.toml`);
  }
  if (!operations.includes(DEPLOY_SCRIPT)) fail(`${OPERATIONS}: must name ${DEPLOY_SCRIPT}`);
}

/** Fails unless the script has a `fly deploy` line, and for each of its deploy lines that lacks one of DEPLOY_FLAGS. */
function checkScript({ text, fail }) {
  const lines = text(DEPLOY_SCRIPT).split("\n").filter((line) => DEPLOY_COMMAND.test(line.trim()));
  if (lines.length === 0) return fail(`${DEPLOY_SCRIPT}: must hold a fly deploy line`);
  for (const line of lines) {
    for (const { flag, keeps } of DEPLOY_FLAGS.filter(({ flag }) => !` ${line} `.includes(` ${flag} `))) {
      fail(`${DEPLOY_SCRIPT}: its fly deploy line must carry ${flag}, which keeps Fly from creating ${keeps}`);
    }
  }
}

export function checkDeployCommand(c) {
  checkOperations(c);
  checkScript(c);
}
