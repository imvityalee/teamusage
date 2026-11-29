// The skill and description rules of check-plugin.mjs: every skill of both plugins, and the wording of the
// descriptions that people read in a listing.
import { readFileSync } from "node:fs";
import path from "node:path";

export const SKILLS = ["usage-dashboard", "usage-stats", "usage-sync"];
const MAX_DESCRIPTION = 1536; // Claude Code truncates longer skill descriptions in its listing
const DASHBOARD_PHRASES = ["open the team dashboard", "открой дашборд команды"];
const PRINT_COMMAND = "dashboard --print";
const NOT_BY_THE_AGENT = "Do not run it yourself";
const MANIFEST = "plugin/.claude-plugin/plugin.json";
const MARKETPLACE = ".claude-plugin/marketplace.json";
const DESCRIBED = [MANIFEST, "codex-plugin/.codex-plugin/plugin.json", MARKETPLACE];

const sameArray = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The frontmatter's `key: value` lines, or undefined when the file has none; a line of another shape is reported. */
function frontmatter(file, text, fail) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!m) {
    fail(`${file}: must start with a --- frontmatter block`);
    return undefined;
  }
  const fields = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2].trim();
    else if (line.trim() !== "") fail(`${file}: frontmatter must be single-line "key: value" entries`);
  }
  return { fields, body: text.slice(m[0].length) };
}

function checkDescription(file, name, description, fail) {
  if (!description) return fail(`${file}: frontmatter description is empty`);
  if (description.length > MAX_DESCRIPTION) fail(`${file}: description is longer than ${MAX_DESCRIPTION} characters`);
  if (!/[а-яё]/i.test(description)) fail(`${file}: description needs Russian trigger phrases`);
  if (name !== "usage-dashboard") return;
  for (const phrase of DASHBOARD_PHRASES) {
    if (!description.includes(phrase)) fail(`${file}: description must say "${phrase}"`);
  }
}

/** The line that first mentions the command that prints a sign-in link must tell the agent not to run it. */
function checkPrintCommand(file, text, fail) {
  const at = text.indexOf(PRINT_COMMAND);
  if (at === -1) return;
  const line = text.slice(at).split("\n")[0];
  if (!line.includes(NOT_BY_THE_AGENT)) fail(`${file}: the first mention of \`${PRINT_COMMAND}\` must be followed by "${NOT_BY_THE_AGENT}"`);
}

function checkSkill(root, dir, name, fail) {
  const file = `${dir}/skills/${name}/SKILL.md`;
  let text;
  try {
    text = readFileSync(path.join(root, file), "utf8");
  } catch {
    return fail(`${file}: missing`);
  }
  const parsed = frontmatter(file, text, fail);
  if (!parsed) return;
  const { fields, body } = parsed;
  if (!sameArray(Object.keys(fields).sort(), ["description", "name"])) fail(`${file}: frontmatter must have exactly name and description`);
  if (fields.name !== name) fail(`${file}: frontmatter name must be "${name}"`);
  checkDescription(file, name, fields.description, fail);
  if (body.trim() === "") fail(`${file}: body is empty`);
  checkPrintCommand(file, text, fail);
}

/** Every skill of both plugins; `pluginFiles` are the files of both plugins, relative to the root, so a stray one under skills/ is reported. */
export function checkSkills(root, pluginFiles, fail) {
  for (const dir of ["plugin", "codex-plugin"]) {
    for (const name of SKILLS) checkSkill(root, dir, name, fail);
  }
  for (const r of pluginFiles) {
    const dir = ["plugin", "codex-plugin"].find((d) => r.startsWith(`${d}/skills/`));
    if (dir && !SKILLS.some((s) => r === `${dir}/skills/${s}/SKILL.md`)) fail(`${r}: unexpected file under ${dir}/skills`);
  }
}

/** The descriptions of both manifests, the marketplace and the client package: none says "self-hosted"; the marketplace's plugin entry equals the manifest's. */
export function checkDescriptions(json, clientPkg, fail) {
  const described = [...DESCRIBED.map((f) => [f, json.get(f)]), ["packages/client/package.json", clientPkg]];
  for (const [file, data] of described) {
    if (typeof data?.description === "string" && /self-hosted/i.test(data.description)) fail(`${file}: description says "self-hosted"`);
  }
  const entry = json.get(MARKETPLACE)?.plugins?.[0]?.description;
  const manifest = json.get(MANIFEST)?.description;
  if (entry !== manifest) fail(`${MARKETPLACE}: the plugin's description must equal ${MANIFEST}'s`);
}
