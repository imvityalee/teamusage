import { expect, test } from "vitest";
import { app, useFreshApp } from "./app.harness.js";

useFreshApp();

const TEAM = "/api/teams/0123456789abcdef";
/** Every hosted-only route there is; each task that adds one adds its row. [method, path, body] */
const HOSTED_ONLY_ROUTES: [string, string, unknown][] = [
  ["GET", TEAM, undefined],
  ["PATCH", TEAM, { name: "Renamed" }],
  ["GET", `${TEAM}/code`, undefined],
  ["POST", `${TEAM}/code/rotate`, undefined],
  ["POST", `${TEAM}/delete`, { name: "Renamed" }],
  ["GET", `${TEAM}/members`, undefined],
  ["POST", `${TEAM}/removals`, { members: [6], machines: [], rotateCode: false }],
  ["GET", `${TEAM}/roles`, undefined],
  ["DELETE", `${TEAM}/roles/3303`, undefined],
  ["POST", `${TEAM}/owner`, { user: 3303 }],
  ["POST", `${TEAM}/invites`, { role: "admin" }],
  ["GET", `${TEAM}/invites`, undefined],
  ["DELETE", `${TEAM}/invites/0123456789abcdef`, undefined],
  ["POST", "/api/invites/accept", { token: "f".repeat(64) }],
  ["POST", "/api/invites/preview", { token: "f".repeat(64) }],
  ["GET", "/api/operator/teams", undefined],
  ["GET", "/api/status", undefined],
];

test.each(HOSTED_ONLY_ROUTES)("a self-hosted server has no route %s %s", async (method, path, body) => {
  const res = await app.request(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not found" });
});
