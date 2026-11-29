import { expect, test } from "vitest";
import { parseServerConfig } from "./config.js";

/** A hosted environment with every required setting and TEAMUSAGE_LITESTREAM_CONFIG set to `path` (left out when undefined). */
const hostedEnv = (path: string | undefined) => ({
  TEAMUSAGE_MODE: "hosted",
  TEAMUSAGE_PUBLIC_URL: "https://teamusage.example",
  TEAMUSAGE_GITHUB_CLIENT_ID: "id",
  TEAMUSAGE_GITHUB_CLIENT_SECRET: "secret",
  TEAMUSAGE_CODE_KEY: Buffer.alloc(32, 7).toString("base64"),
  ...(path === undefined ? {} : { TEAMUSAGE_LITESTREAM_CONFIG: path }),
});
const litestreamConfigOf = (path: string | undefined) => parseServerConfig(hostedEnv(path), []).hosted?.litestreamConfig;

test("a hosted configuration reads the path of Litestream's configuration as it is", () => {
  expect(litestreamConfigOf("/etc/litestream.yml")).toBe("/etc/litestream.yml");
  expect(litestreamConfigOf("/etc/lite stream;x.yml")).toBe("/etc/lite stream;x.yml");
});

test("unset or empty turns the backup check off", () => {
  expect(litestreamConfigOf(undefined)).toBeUndefined();
  expect(litestreamConfigOf("")).toBeUndefined();
});

test("a self-hosted configuration ignores the setting", () => {
  const config = parseServerConfig({ TEAMUSAGE_LITESTREAM_CONFIG: "/etc/litestream.yml" }, []);
  expect(config.mode).toBe("self-hosted");
  expect(config.hosted).toBeUndefined();
  expect(JSON.stringify(config)).not.toContain("litestream");
});
