// Tests for the skill and description rules of check-plugin.mjs (check-plugin-skills.mjs): each is broken in a
// temporary copy of the plugins and must be reported. Run with: node --test scripts/check-plugin.skills.test.mjs
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { test } from "node:test";
import { copy, expectFailure, replaced } from "./check-plugin.fixture.mjs";

const DASHBOARD_SKILL = "plugin/skills/usage-dashboard/SKILL.md";
const C_DASHBOARD_SKILL = "codex-plugin/skills/usage-dashboard/SKILL.md";
const DESCRIPTIONS = [
  "plugin/.claude-plugin/plugin.json",
  "codex-plugin/.codex-plugin/plugin.json",
  ".claude-plugin/marketplace.json",
  "packages/client/package.json",
];

test("the repository passes with the usage-dashboard skill in both plugins", () => assert.deepEqual(copy(), []));

test("usage-dashboard missing from either plugin", () => {
  for (const skill of [DASHBOARD_SKILL, C_DASHBOARD_SKILL]) {
    const dir = skill.replace("/SKILL.md", "");
    expectFailure(copy(({ file }) => rmSync(file(dir), { recursive: true })), new RegExp(`${skill.replace(/\./g, "\\.")}: missing`));
  }
});

test("a usage-dashboard description without a Russian phrase", () => {
  for (const skill of [DASHBOARD_SKILL, C_DASHBOARD_SKILL]) {
    expectFailure(
      copy(({ text }) => text(skill, (s) => replaced(s, /^description: .*$/m, "description: Open the team dashboard in the browser."))),
      /description needs Russian trigger phrases/,
    );
  }
});

test("a usage-dashboard description without the phrase in either language", () => {
  for (const skill of [DASHBOARD_SKILL, C_DASHBOARD_SKILL]) {
    expectFailure(
      copy(({ text }) => text(skill, (s) => replaced(s, '"open the team dashboard", ', ""))),
      /description must say "open the team dashboard"/,
    );
    expectFailure(
      copy(({ text }) => text(skill, (s) => replaced(s, '"открой дашборд команды", ', ""))),
      /description must say "открой дашборд команды"/,
    );
  }
});

test("a manifest, marketplace or package description that says self-hosted", () => {
  for (const file of DESCRIPTIONS) {
    expectFailure(
      copy(({ json }) => json(file, (d) => (d.description = `${d.description} on a self-hosted server`))),
      new RegExp(`${file.replace(/\./g, "\\.")}: description says "self-hosted"`),
    );
  }
});

test("the marketplace's plugin entry says what the plugin manifest says", () => {
  expectFailure(
    copy(({ json }) => json(".claude-plugin/marketplace.json", (d) => (d.plugins[0].description = "something else"))),
    /marketplace\.json: the plugin's description must equal plugin\/\.claude-plugin\/plugin\.json's/,
  );
});

test("a skill that does not forbid running `dashboard --print` itself", () => {
  for (const skill of [DASHBOARD_SKILL, C_DASHBOARD_SKILL]) {
    expectFailure(
      copy(({ text }) => text(skill, (s) => replaced(s, "Do not run it yourself.", ""))),
      /the first mention of `dashboard --print` must be followed by "Do not run it yourself"/,
    );
  }
});

test("the sentence that forbids running `dashboard --print` must come after it, on its line", () => {
  const pattern = /the first mention of `dashboard --print` must be followed by "Do not run it yourself"/;
  const sentence = "Do not run it yourself.";
  const command = /run `npx -y teamusage@[^\s`]+ dashboard --print`/;
  for (const skill of [DASHBOARD_SKILL, C_DASHBOARD_SKILL]) {
    expectFailure(copy(({ text }) => text(skill, (s) => replaced(s, ` ${sentence}`, `\n${sentence}`))), pattern);
    expectFailure(
      copy(({ text }) => text(skill, (s) => replaced(replaced(s, ` ${sentence}`, ""), command, (found) => `${sentence} ${found}`))),
      pattern,
    );
  }
});
