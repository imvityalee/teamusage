import { expect, test } from "vitest";
import type { Failing } from "./service-status.js";
import { hostedApp } from "./hosted.fixture.js";

/** The answer of GET /api/status on a hosted app whose status says `failing`. */
async function statusWhen(failing: Failing[]) {
  const { app } = hostedApp({ status: () => failing });
  const res = await app.request("/api/status");
  return { status: res.status, cacheControl: res.headers.get("cache-control"), body: await res.text() };
}

test("nothing failing answers 200 ok, with nothing else in the body", async () => {
  expect(await statusWhen([])).toEqual({ status: 200, cacheControl: "no-store", body: '{"ok":true}' });
});

test("something failing answers 503 with the names of what fails, and nothing else", async () => {
  expect(await statusWhen(["backup"])).toEqual({ status: 503, cacheControl: "no-store", body: '{"ok":false,"failing":["backup"]}' });
  expect(await statusWhen(["storage", "backup"])).toEqual({
    status: 503,
    cacheControl: "no-store",
    body: '{"ok":false,"failing":["storage","backup"]}',
  });
  expect(await statusWhen(["backup-size"])).toEqual({
    status: 503,
    cacheControl: "no-store",
    body: '{"ok":false,"failing":["backup-size"]}',
  });
});

test("the status is asked again at each request and needs no session", async () => {
  let failing: Failing[] = ["storage"];
  const { app } = hostedApp({ status: () => failing });
  expect((await app.request("/api/status")).status).toBe(503);
  failing = [];
  expect((await app.request("/api/status")).status).toBe(200);
});
