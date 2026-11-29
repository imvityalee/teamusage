import { expect, test } from "vitest";
import { HOSTED_SERVER_URL } from "./hosted.js";

test("the hosted service's address is the https origin teamusage.dev, with no path", () => {
  expect(HOSTED_SERVER_URL).toBe("https://teamusage.dev");
  const url = new URL(HOSTED_SERVER_URL);
  expect(url.origin).toBe(HOSTED_SERVER_URL);
  expect(url.pathname).toBe("/");
});
