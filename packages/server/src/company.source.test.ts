import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const SRC = dirname(fileURLToPath(import.meta.url));
/** The files that read, build and answer the company view: none of them is a test, a fixture or a harness. */
const READS = /^(company-[\w-]+|activity-rows|routes-company|stats-request)\.ts$/;
const WRITES = /\b(insert|update|delete|replace)\b|writing\(|\.exec\(|\.run\(/i;

test("the company view's reads write nothing: no statement that changes a row and no write transaction", () => {
  const files = readdirSync(SRC).filter((name) => READS.test(name));
  expect(files).toEqual([
    "activity-rows.ts",
    "company-attention.ts",
    "company-completeness.ts",
    "company-evidence.ts",
    "company-groups.ts",
    "company-math.ts",
    "company-members.ts",
    "company-model.ts",
    "company-plan-rows.ts",
    "company-rows.ts",
    "company-scores.ts",
    "company-seats.ts",
    "company-tiles.ts",
    "company-trend.ts",
    "company-view.ts",
    "company-window.ts",
    "company-work.ts",
    "routes-company.ts",
    "stats-request.ts",
  ]);
  expect(files.filter((name) => WRITES.test(readFileSync(join(SRC, name), "utf8")))).toEqual([]);
});
