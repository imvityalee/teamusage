// The hosted address rules of check-plugin.mjs. The address is written once, as HOSTED_SERVER_URL in
// packages/shared/src/hosted.ts; the manifest's description, the skills and the docs cannot import it, so they are held to it here.
import { readFileSync } from "node:fs";
import path from "node:path";

const HOSTED_FILE = "packages/shared/src/hosted.ts";
const MANIFEST = "plugin/.claude-plugin/plugin.json";
const DOCS = ["README.md", "SELF-HOSTING.md", "packages/client/README.md"];
// The docs that must name the address.
const NAMING_DOCS = ["README.md", "packages/client/README.md"];
// An address whose host (with its port) contains "teamus": `https://teamusage.dev`, a typo of it, a longer host. Not `teamusage.sqlite`.
const TEAMUSAGE_ADDRESS = /https?:\/\/[^\s/)`'"]*teamus[^\s/)`'"]*/g;
// Any address, host and port only; in a sentence that says "hosted service" it must be the hosted one, whatever its host.
const ANY_ADDRESS = /https?:\/\/[^\s/)`'"]+/g;
const HOSTED_SERVICE = /hosted service/i;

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

/**
 * The sentences of `text`, the end of a line also ending one. In "the hosted service at https://teamusage.dev. For your
 * own server, for example https://usage.example.com." the example is in a sentence of its own.
 */
const sentences = (text) => text.split("\n").flatMap((line) => line.split(/(?<=\.)\s+/));

/**
 * The addresses in `text` other than the hosted one: those whose host contains "teamus", and any in a sentence that
 * says "hosted service". A full stop or comma that ends a sentence is not part of an address.
 */
function otherAddresses(text, hosted) {
  const asHosted = sentences(text).filter((sentence) => HOSTED_SERVICE.test(sentence)).flatMap((sentence) => sentence.match(ANY_ADDRESS) ?? []);
  const addresses = [...(text.match(TEAMUSAGE_ADDRESS) ?? []), ...asHosted].map((address) => address.replace(/[.,;:]+$/, ""));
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
  for (const doc of NAMING_DOCS) if (!read(root, doc).includes(hosted)) fail(`${doc}: must name ${hosted}`);
}
