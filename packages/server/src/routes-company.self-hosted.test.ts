import { expect, test } from "vitest";
import { app, bearer, getStatsReq, post, register, useFreshApp } from "./app.harness.js";
import { record } from "./app.fixture.js";

// A self-hosted server has no company view: its routes are not there, whoever asks.

useFreshApp();

test.each(["/api/company?to=2026-11-01", "/api/company/evidence?to=2026-11-01&member=me"])("%s is not found on a self-hosted server", async (path) => {
  const { token } = await register();
  expect((await post("/api/usage", { records: [record()] }, bearer(token))).status).toBe(200);
  expect((await getStatsReq("from=2026-11-01&to=2026-11-01&member=me", bearer(token))).status).toBe(200);
  for (const headers of [bearer(token), {}]) {
    const res = await app.request(path, { headers });
    expect({ status: res.status, body: await res.json() }).toEqual({ status: 404, body: { error: "not found" } });
  }
});
