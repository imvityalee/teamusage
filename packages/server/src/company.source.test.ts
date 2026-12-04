import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const SRC = dirname(fileURLToPath(import.meta.url));
/** The files that read for the company view: none of them is a test, a fixture or a harness. */
const READS = /^(company-[\w-]+|activity-rows)\.ts$/;
const WRITES = /\b(insert|update|delete|replace)\b|writing\(|\.exec\(|\.run\(/i;

test("the company view's reads write nothing: no statement that changes a row and no write transaction", () => {
  const files = readdirSync(SRC).filter((name) => READS.test(name));
  expect(files).toEqual(["activity-rows.ts", "company-members.ts", "company-rows.ts", "company-window.ts"]);
  expect(files.filter((name) => WRITES.test(readFileSync(join(SRC, name), "utf8")))).toEqual([]);
});
