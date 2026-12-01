import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { BY_APPROVAL, SIGN_UPS_PAUSED } from "./create-form.js";

const routes = readFileSync(new URL("../../../src/routes-teams.ts", import.meta.url), "utf8");

test("the refusal texts the form matches are the texts the server's route file holds", () => {
  expect(routes).toContain(`const BY_APPROVAL = "${BY_APPROVAL}"`);
  expect(routes).toContain(`const SIGN_UPS_PAUSED = "${SIGN_UPS_PAUSED}"`);
});
