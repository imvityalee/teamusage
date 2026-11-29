// The hosted address rules of check-plugin.mjs. The address is written once, as HOSTED_SERVER_URL in
// packages/shared/src/hosted.ts; the manifest's description, the skills and the docs cannot import it, so they are held to it here.
import { readFileSync } from "node:fs";
import path from "node:path";

const HOSTED_FILE = "packages/shared/src/hosted.ts";
const MANIFEST = "plugin/.claude-plugin/plugin.json";
const DOCS = ["README.md", "SELF-HOSTING.md", "packages/client/README.md"];
// An address whose host (with its port) contains "teamus": `https://teamusage.dev`, a typo of it, a longer host. Not `teamusage.sqlite`.
const TEAMUSAGE_ADDRESS = /https?:\/\/[^\s/)`'"]*teamus[^\s/)`'"]*/g;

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

/** The addresses in `text` whose host contains "teamus", other than the hosted one; a full stop or comma that ends a sentence is not part of an address. */
function otherAddresses(text, hosted) {
  const addresses = (text.match(TEAMUSAGE_ADDRESS) ?? []).map((address) => address.replace(/[.,;:]+$/, ""));
  return [...new Set(addresses)].filter((address) => address !== hosted);
}

/** The address `HOSTED_SERVER_URL` holds in packages/shared/src/hosted.ts, or undefined when the file does not define it. */
export const hostedAddress = (root) => /HOSTED_SERVER_URL = "([^"]+)"/.exec(read(root, HOSTED_FILE))?.[1];

/** `pluginFiles`: the files of both plugins, relative to `root`. */
export function checkHostedAddress(root, pluginFiles, fail) {
  const hosted = hostedAddress(root);
  if (hosted === undefined) return fail(`${HOSTED_FILE}: must define HOSTED_SERVER_URL`);
  for (const file of [...pluginFiles, ...DOCS]) {
    for (const address of otherAddresses(read(root, file), hosted)) fail(`${file}: names ${address}, not ${hosted}`);
  }
  if (!serverUrlDescription(root).includes(hosted)) fail(`${MANIFEST}: userConfig.server_url description must name ${hosted}`);
  if (!read(root, DOCS[0]).includes(hosted)) fail(`${DOCS[0]}: must name ${hosted}`);
}
