import { expect, test } from "vitest";
import { deps } from "./sync.fixture.js";
import { syncDefaults } from "./sync.js";

test("a test sync is given every dependency: none falls to the default that reads this machine's login or logs", () => {
  expect(Object.keys(deps("http://127.0.0.1:1")).sort()).toEqual(Object.keys(syncDefaults()).sort());
});
