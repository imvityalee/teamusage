import { describe, expect, test } from "vitest";
import { parseServerConfig } from "./config.js";

const CREATORS_MESSAGE = "TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS must be * or GitHub user ids separated by commas, for example 1234567,7654321";
const CONTACT_MESSAGE = "TEAMUSAGE_BETA_CONTACT must be one e-mail address";

/** A hosted environment with every required setting and the two beta settings (left out when undefined). */
const hostedEnv = (creators: string | undefined, contact?: string) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_PUBLIC_URL: "https://teamusage.example",
  TEAMUSAGE_GITHUB_CLIENT_ID: "id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "secret",
  TEAMUSAGE_CODE_KEY: Buffer.alloc(32, 7).toString("base64"),
  ...(creators === undefined ? {} : { TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS: creators }),
  ...(contact === undefined ? {} : { TEAMUSAGE_BETA_CONTACT: contact }),
});
const creatorsOf = (value: string | undefined) => parseServerConfig(hostedEnv(value), []).hosted?.teamCreators;
const contactOf = (value: string | undefined) => parseServerConfig(hostedEnv(undefined, value), []).hosted?.betaContact;

/** The message of the error `read` throws; "" when it does not. */
function refusal(read: () => unknown): string {
  try {
    read();
  } catch (err) {
    return (err as Error).message;
  }
  return "";
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => String(1000 + i));

describe("TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS", () => {
  test("unset and empty list nobody: the operators alone create teams", () => {
    expect(creatorsOf(undefined)).toEqual(new Set());
    expect(creatorsOf("")).toEqual(new Set());
  });

  test("a star alone is every GitHub account", () => {
    expect(creatorsOf("*")).toBe("anyone");
  });

  test("ids separated by commas are read as numbers, with spaces around a comma as the operators' list allows", () => {
    expect(creatorsOf("1")).toEqual(new Set([1]));
    expect(creatorsOf("1,2")).toEqual(new Set([1, 2]));
    expect(creatorsOf("1 , 2")).toEqual(new Set([1, 2]));
  });

  test("a space before the first id or after the last is refused, as in the operators' list", () => {
    expect(refusal(() => creatorsOf(" 1 , 2 "))).toBe(CREATORS_MESSAGE);
  });

  test("a star with spaces around it is refused, not read as every account", () => {
    expect(refusal(() => creatorsOf(" * "))).toBe(CREATORS_MESSAGE);
  });

  test("500 ids are accepted and 501 are refused", () => {
    expect(creatorsOf(ids(500).join(","))).toEqual(new Set(ids(500).map(Number)));
    expect(refusal(() => creatorsOf(ids(501).join(",")))).toBe(CREATORS_MESSAGE);
  });

  test.each([
    ["a word among the ids", "1,x"],
    ["a star among the ids", "*,1"],
    ["a star with a tab", "*\t"],
    ["two stars", "**"],
    ["a trailing comma", "1,2,"],
    ["a leading comma", ",1"],
    ["a zero", "0"],
    ["a 17-digit id", "12345678901234567"],
  ])("%s stops the start with the fixed message, which never holds the value", (_label, value) => {
    const message = refusal(() => creatorsOf(value));
    expect(message).toBe(CREATORS_MESSAGE);
    expect(message).not.toContain(value);
  });

  test("a self-hosted configuration does not read it, even when malformed", () => {
    const config = parseServerConfig({ TEAMUSAGE_TEAM_CREATOR_GITHUB_IDS: "not ids at all" }, []);
    expect(config.mode).toBe("self-hosted");
    expect(config.hosted).toBeUndefined();
  });
});

describe("TEAMUSAGE_BETA_CONTACT", () => {
  test("unset and empty give no contact", () => {
    expect(contactOf(undefined)).toBeNull();
    expect(contactOf("")).toBeNull();
  });

  test("one e-mail address is kept as it is", () => {
    expect(contactOf("owner@example.com")).toBe("owner@example.com");
  });

  test("254 characters are accepted and 255 are refused", () => {
    const address = (length: number) => `${"a".repeat(length - "@example.com".length)}@example.com`;
    expect(contactOf(address(254))).toBe(address(254));
    expect(refusal(() => contactOf(address(255)))).toBe(CONTACT_MESSAGE);
  });

  test.each([
    ["two @", "owner@@example.com"],
    ["two addresses", "a@example.com@example.com"],
    ["no @", "owner.example.com"],
    ["nothing before the @", "@example.com"],
    ["nothing after the @", "owner@"],
    ["a space", "own er@example.com"],
    ["a space around", " owner@example.com"],
    ["a tab", "owner@example.com\t"],
    ["a line break", "owner@example.com\nbcc@example.com"],
  ])("%s stops the start with the fixed message, which never holds the value", (_label, value) => {
    const message = refusal(() => contactOf(value));
    expect(message).toBe(CONTACT_MESSAGE);
    expect(message).not.toContain(value);
  });

  test("shapes with + . _ - in the part before the @ and . - in the part after are accepted", () => {
    for (const address of ["a.b_c+tag-d@example.com", "o@a-b.example.com", "9@9.sub.example.com"]) expect(contactOf(address)).toBe(address);
  });

  // Anything outside the allowed letters, digits and . _ + - (before) or . - (after) is refused, on either side.
  const FORBIDDEN = [..."?&#%<>\"',;:/\\ \t\n\u00a0\u200b\u202e\u0085\u0080", "é", "я", "\u{1f600}"];
  const label = (c: string) => `U+${c.codePointAt(0)!.toString(16).padStart(4, "0")}`;
  test.each(FORBIDDEN.map((c) => [label(c), c]))("%s is refused before the @ and after it", (_label, c) => {
    for (const address of [`own${c}er@example.com`, `owner@exa${c}mple.com`]) {
      expect(refusal(() => contactOf(address)), address).toBe(CONTACT_MESSAGE);
    }
  });

  test("a self-hosted configuration does not read it, even when malformed", () => {
    const config = parseServerConfig({ TEAMUSAGE_BETA_CONTACT: "not an address" }, []);
    expect(config.hosted).toBeUndefined();
  });
});
