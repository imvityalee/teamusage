import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** The bullet of each skill that explains "teamusage is not set up": what a person with nothing configured is told to fill in. */
const BULLET = /^- "teamusage is not set up":.*$/m;

const skillFiles = ["plugin", "codex-plugin"].flatMap((plugin) =>
  ["usage-dashboard", "usage-stats", "usage-sync"].map((skill) => `${plugin}/skills/${skill}/SKILL.md`),
);
const bulletOf = (file: string): string => BULLET.exec(readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8"))?.[0] ?? "";

test.each(skillFiles)("%s: the 'is not set up' bullet asks for the invite code, name and email, and the server URL only for a team's own server", (file) => {
  const bullet = bulletOf(file);
  expect(bullet).toContain("the invite code, name and email");
  expect(bullet).toContain("the server URL only if their team runs its own server");
  expect(bullet).not.toContain("server URL, invite code");
  expect(bullet).not.toContain("the server URL, ");
});
