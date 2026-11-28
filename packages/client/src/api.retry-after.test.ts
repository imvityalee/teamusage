import { afterEach, expect, test, vi } from "vitest";
import { ApiError, upload } from "./api.js";

const TOKEN = "tok-SECRET-91b2";
const refusal = (headers: Record<string, string>, status = 429) =>
  new Response(JSON.stringify({ error: "slow down" }), { status, headers: { "Content-Type": "application/json", ...headers } });
const stub = (res: Response) => vi.stubGlobal("fetch", vi.fn(async () => res));
const refusedWith = async (res: Response): Promise<ApiError> => {
  stub(res);
  try {
    await upload("https://u.example.com", TOKEN, []);
  } catch (e) {
    return e as ApiError;
  }
  throw new Error("the refusal did not throw");
};

afterEach(() => vi.unstubAllGlobals());

test("a refusal with Retry-After: 37 carries 37 seconds, and its message is what it was", async () => {
  const err = await refusedWith(refusal({ "Retry-After": "37" }));
  expect(err).toBeInstanceOf(ApiError);
  expect(err.status).toBe(429);
  expect(err.retryAfterSeconds).toBe(37);
  expect(err.message).toBe("server responded 429: slow down");
});

test.each([["1", 1], ["86400", 86_400]])("Retry-After %s is kept as %i", async (header, seconds) => {
  expect((await refusedWith(refusal({ "Retry-After": header }))).retryAfterSeconds).toBe(seconds);
});

test.each([["0"], ["-1"], ["1.5"], ["abc"], ["86401"], ["Wed, 21 Oct 2026 07:28:00 GMT"], [""]])(
  "Retry-After %j is not a number of seconds from 1 to 86,400: undefined",
  async (header) => {
    expect((await refusedWith(refusal({ "Retry-After": header }))).retryAfterSeconds).toBeUndefined();
  },
);

test("a refusal without Retry-After carries none", async () => {
  expect((await refusedWith(refusal({}))).retryAfterSeconds).toBeUndefined();
});

test("a refusal that is not a 429 carries the header too", async () => {
  const err = await refusedWith(refusal({ "Retry-After": "5" }, 503));
  expect([err.status, err.retryAfterSeconds]).toEqual([503, 5]);
});

test("a 200 never reads the header", async () => {
  const headers = new Headers({ "Content-Type": "application/json", "Retry-After": "9" });
  const get = vi.spyOn(headers, "get");
  const res = new Response(JSON.stringify({ stored: 1, kept: 0 }), { status: 200, headers });
  Object.defineProperty(res, "headers", { value: headers });
  stub(res);
  await expect(upload("https://u.example.com", TOKEN, [])).resolves.toEqual({ stored: 1, kept: 0 });
  expect(get.mock.calls.map(([name]) => name.toLowerCase())).not.toContain("retry-after");
});

test("an error made without the number carries none", () => {
  expect(new ApiError(0, "could not reach the server").retryAfterSeconds).toBeUndefined();
  expect(new ApiError(429, "x", 12).retryAfterSeconds).toBe(12);
});
