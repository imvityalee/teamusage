import { expect, test } from "vitest";
import { parseServerConfig } from "./config.js";

const MESSAGE = "TEAMUSAGE_OPERATOR_GITHUB_IDS must be GitHub user ids separated by commas, for example 1234567,7654321";

/** A hosted environment with every required setting and the operator ids `ids` (left out when undefined). */
const hostedEnv = (ids: string | undefined) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_PUBLIC_URL: "https://teamusage.example",
  TEAMUSAGE_GITHUB_CLIENT_ID: "id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "secret",
  TEAMUSAGE_CODE_KEY: Buffer.alloc(32, 7).toString("base64"),
  ...(ids === undefined ? {} : { TEAMUSAGE_OPERATOR_GITHUB_IDS: ids }),
});
const operatorsOf = (ids: string | undefined) => parseServerConfig(hostedEnv(ids), []).hosted?.operatorGithubIds;

test("unset and empty give no operator", () => {
  expect(operatorsOf(undefined)).toEqual([]);
  expect(operatorsOf("")).toEqual([]);
});

test("ids separated by commas, with spaces around a comma, are read as numbers", () => {
  expect(operatorsOf("1234567, 7654321")).toEqual([1234567, 7654321]);
  expect(operatorsOf("1234567")).toEqual([1234567]);
});

test("twenty ids and a sixteen-digit id are accepted", () => {
  const twenty = Array.from({ length: 20 }, (_, i) => String(1000 + i));
  expect(operatorsOf(twenty.join(","))).toEqual(twenty.map(Number));
  expect(operatorsOf("1234567890123456")).toEqual([1234567890123456]);
});

const twentyOne = Array.from({ length: 21 }, (_, i) => String(1000 + i)).join(",");
test.each([
  ["12a", "12a"],
  ["0", "0"],
  ["-5", "-5"],
  ["1,,2", "1,,2"],
  ["1 2", "1 2"],
  ["21 ids", twentyOne],
  ["a 17-digit id", "12345678901234567"],
  ["a 16-digit id above the largest safe integer", "9999999999999999"],
])(
  "%s stops the start with the fixed message, which never holds the value",
  (_label, ids) => {
    let message = "";
    try {
      operatorsOf(ids);
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toBe(MESSAGE);
    expect(message).not.toContain(ids);
  },
);

test("a self-hosted configuration does not read the variable", () => {
  const config = parseServerConfig({ TEAMUSAGE_OPERATOR_GITHUB_IDS: "not ids at all" }, []);
  expect(config.mode).toBe("self-hosted");
  expect(config.hosted).toBeUndefined();
});
