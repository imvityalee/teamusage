import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/src/**/*.test.ts"],
    // No test reads the Claude Code login or session logs of the machine it runs on: a sync's defaults look here.
    env: { CLAUDE_CONFIG_DIR: "/nonexistent/teamusage-tests" },
  },
});
