// The hosted address rules of check-plugin.mjs. The address is written once, as HOSTED_SERVER_URL in
// packages/shared/src/hosted.ts; the manifest's description, the skills and the docs cannot import it, so they are held to it here.
import { readFileSync } from "node:fs";
import path from "node:path";

const HOSTED_FILE = "packages/shared/src/hosted.ts";
const MANIFEST = "plugin/.claude-plugin/plugin.json";
const DOCS = ["README.md", "SELF-HOSTING.md"];
// An address on a teamusage domain: `https://teamusage.dev`, `https://www.teamusage.dev:8443/path`. Not `teamusage.sqlite`.
const TEAMUSAGE_ADDRESS = /https?:\/\/(?:[\w-]+\.)*teamusage\.[a-z]{2,}(?::\d+)?/g;

/** The file's text, or "" when it cannot be read: check-plugin.mjs already reports a missing file. */
function read(root, file) {
  try {
    return readFileSync(path.join(root, file), "utf8");
  } catch {
    return "";
  }
}

/** The manifest's server_url description, or "" when the manifest is not valid JSON (reported elsewhere). */
function serverUrlDescription(root) {
  try {
    return JSON.parse(read(root, MANIFEST)).userConfig?.server_url?.description ?? "";
  } catch {
    return "";
  }
}

/** What `fail` is told for every address of a teamusage domain in `text` that is not the hosted one. */
function otherAddresses(text, hosted) {
  return [...new Set(text.match(TEAMUSAGE_ADDRESS) ?? [])].filter((address) => address !== hosted);
}

/** `pluginFiles`: the files of both plugins, relative to `root`. */
export function checkHostedAddress(root, pluginFiles, fail) {
  const hosted = /HOSTED_SERVER_URL = "([^"]+)"/.exec(read(root, HOSTED_FILE))?.[1];
  if (hosted === undefined) return fail(`${HOSTED_FILE}: must define HOSTED_SERVER_URL`);
  for (const file of [...pluginFiles, ...DOCS]) {
    for (const address of otherAddresses(read(root, file), hosted)) fail(`${file}: names ${address}, not ${hosted}`);
  }
  if (!serverUrlDescription(root).includes(hosted)) fail(`${MANIFEST}: userConfig.server_url description must name ${hosted}`);
  if (!read(root, DOCS[0]).includes(hosted)) fail(`${DOCS[0]}: must name ${hosted}`);
}
