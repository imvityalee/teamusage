import { expect, test } from "vitest";
import { offenders } from "./source-files.fixture.js";

test("every transaction goes through writing(): only db.ts and the upgrade runner open one themselves", () => {
  expect(offenders(/db\.transaction\(/, ["db.ts", "migrate.ts"])).toEqual([]);
});
