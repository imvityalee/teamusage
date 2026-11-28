import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, register, upload } from "./api.js";
import { saveConfig } from "./config.js";
import { deps, INVITE, makeConfigHome, removeConfigHome, TOKEN } from "./sync.fixture.js";
import { sync } from "./sync.js";
import { MAX_WAITS } from "./upload.js";

vi.mock("./api.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api.js")>()),
  upload: vi.fn(),
  register: vi.fn(),
}));

const SERVER_URL = "https://usage.test";
const tooMany = (text = "server responded 429: too many uploads; try again in a minute") => new ApiError(429, text, 1);

let home: string;

beforeEach(() => {
  home = makeConfigHome();
  vi.mocked(upload).mockReset();
  vi.mocked(register).mockReset().mockResolvedValue({ token: "tok-after-401" });
  saveConfig({
    serverUrl: SERVER_URL, name: "Ann", email: "ann@example.com", token: TOKEN, tokenServerUrl: SERVER_URL,
    tokenEmail: "ann@example.com", inviteCode: INVITE,
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  removeConfigHome(home);
});

test("the resend after a 401 draws on the same wait budget as the first send: four waits in one sync, never more", async () => {
  const last = tooMany("server responded 429: the fifth refusal");
  const answers = [tooMany(), tooMany(), tooMany(), new ApiError(401, "server responded 401: unauthorized"), tooMany(), last];
  for (const answer of answers) vi.mocked(upload).mockRejectedValueOnce(answer);
  vi.mocked(upload).mockResolvedValue({ stored: 3, kept: 0 });   // a fresh budget would wait once more and get here
  const sleep = vi.fn(async () => {});

  await expect(sync({ deps: deps(SERVER_URL, { env: {}, sleep }) })).rejects.toBe(last);
  expect(register).toHaveBeenCalledTimes(1);
  expect(sleep).toHaveBeenCalledTimes(MAX_WAITS);
  expect(upload).toHaveBeenCalledTimes(answers.length);
});
