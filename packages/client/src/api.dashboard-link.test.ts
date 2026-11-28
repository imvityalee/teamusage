import { afterEach, expect, test, vi } from "vitest";
import { ApiError, requestDashboardLink } from "./api.js";

const TOKEN = "tok-SECRET-link";
const answering = (res: Response) => {
  const f = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => res);
  vi.stubGlobal("fetch", f);
  return f;
};
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

test("requestDashboardLink posts with the bearer token to the server's dashboard-link path and returns the answer", async () => {
  const path = `/open#${"ab".repeat(32)}`;
  const f = answering(jsonRes({ path, expiresIn: 300 }));
  expect(await requestDashboardLink("https://u.example.com/team", TOKEN)).toEqual({ path, expiresIn: 300 });
  const [url, init] = f.mock.calls[0]!;
  expect(url).toBe("https://u.example.com/team/api/dashboard-link");
  expect(init?.method).toBe("POST");
  expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`);
  expect(init?.redirect).toBe("error");
});

test.each([[{ path: 1, expiresIn: 300 }], [{ path: "/open#x" }], [[]], [null]])("an answer of %j is unexpected", async (body) => {
  answering(jsonRes(body));
  await expect(requestDashboardLink("https://u.example.com", TOKEN)).rejects.toThrow("the server sent an unexpected response");
});

test("a refusal is the ApiError with its status", async () => {
  answering(jsonRes({ error: "this team's dashboard is limited to its admins" }, 403));
  const failure = await requestDashboardLink("https://u.example.com", TOKEN).catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(ApiError);
  expect((failure as ApiError).status).toBe(403);
});
