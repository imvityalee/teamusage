import { beforeEach, expect, test, vi } from "vitest";
import type { UsageRecord } from "@teamusage/shared";
import { ApiError, upload } from "./api.js";
import { many, TOKEN } from "./sync.fixture.js";
import { MAX_WAIT_SECONDS, MAX_WAITS, uploadPasses, type Pacing } from "./upload.js";

vi.mock("./api.js", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api.js")>()), upload: vi.fn() }));

const SERVER_URL = "https://usage.test";
type Answer = { stored: number; kept: number } | ApiError;

const ok = (stored: number, kept = 0): Answer => ({ stored, kept });
const refused = (status: number, retryAfterSeconds?: number, text = `server responded ${status}`) =>
  new ApiError(status, text, retryAfterSeconds);

/** What happened, in order: each request with the size of its chunk, each wait with its milliseconds. */
const events: string[] = [];
const uploadMock = vi.mocked(upload);
const sleep = vi.fn(async (ms: number) => {
  events.push(`sleep ${ms}`);
});
const onWait = vi.fn((seconds: number) => {
  events.push(`told ${seconds}`);
});
/** A patient pacing with a fresh wait budget, made again before each test. */
let patient: Pacing;

/** Each upload, in turn, answers the next of `answers`. */
function script(answers: Answer[]): void {
  for (const answer of answers) {
    uploadMock.mockImplementationOnce(async (_url, _token, records) => {
      events.push(`send ${records.length}`);
      if (answer instanceof ApiError) throw answer;
      return answer;
    });
  }
}

/** The records of `many` are numbered by their model; [from, to) of each request. */
const indexOf = (r: UsageRecord) => Number(r.model.replace("model-", ""));
const sentChunks = () =>
  uploadMock.mock.calls.map(([, , records]) => [Math.min(...records.map(indexOf)), Math.max(...records.map(indexOf)) + 1]);

beforeEach(() => {
  uploadMock.mockReset();
  sleep.mockClear();
  onWait.mockClear();
  events.length = 0;
  patient = { patient: true, sleep, onWait, waits: { made: 0 } };
});

test("a short Retry-After is waited out and the same chunk is sent again", async () => {
  script([ok(500), refused(429, 37), ok(500), ok(200)]);
  const counts = await uploadPasses(SERVER_URL, TOKEN, [many(1200)], patient);
  expect(sleep.mock.calls).toEqual([[38_000]]);
  expect(sentChunks()).toEqual([[0, 500], [500, 1000], [500, 1000], [1000, 1200]]);   // [from, to) of each request
  expect(counts).toEqual({ stored: 1200, kept: 0 });
});

test("a Retry-After of MAX_WAIT_SECONDS is waited, one second more", async () => {
  script([refused(429, MAX_WAIT_SECONDS), ok(3, 1)]);
  expect(await uploadPasses(SERVER_URL, TOKEN, [many(4)], patient)).toEqual({ stored: 3, kept: 1 });
  expect(MAX_WAIT_SECONDS).toBe(90);
  expect(sleep.mock.calls).toEqual([[91_000]]);
});

test("a Retry-After one second over MAX_WAIT_SECONDS is thrown at once", async () => {
  const err = refused(429, MAX_WAIT_SECONDS + 1);
  script([err]);
  await expect(uploadPasses(SERVER_URL, TOKEN, [many(4)], patient)).rejects.toBe(err);
  expect(sleep).not.toHaveBeenCalled();
  expect(uploadMock).toHaveBeenCalledTimes(1);
});

test("a 429 without a Retry-After is thrown at once", async () => {
  const err = refused(429);
  script([err]);
  await expect(uploadPasses(SERVER_URL, TOKEN, [many(4)], patient)).rejects.toBe(err);
  expect(sleep).not.toHaveBeenCalled();
});

test.each([409, 507, 400, 401])("a %i is thrown at once whatever its Retry-After", async (status) => {
  const err = refused(status, 5);
  script([err]);
  await expect(uploadPasses(SERVER_URL, TOKEN, [many(4)], patient)).rejects.toBe(err);
  expect(sleep).not.toHaveBeenCalled();
  expect(onWait).not.toHaveBeenCalled();
});

test("patient: false throws the first 429 and never sleeps", async () => {
  const err = refused(429, 37);
  script([ok(500), err]);
  await expect(uploadPasses(SERVER_URL, TOKEN, [many(1000)], { ...patient, patient: false })).rejects.toBe(err);
  expect(sleep).not.toHaveBeenCalled();
  expect(uploadMock).toHaveBeenCalledTimes(2);
});

test("five 429s in one sync: four waits, then the fifth is thrown, the server's own error unchanged", async () => {
  const fifth = refused(429, 7, "server responded 429: too many uploads; try again in a minute");
  script([refused(429, 3), refused(429, 4), refused(429, 5), refused(429, 6), fifth]);
  const thrown = await uploadPasses(SERVER_URL, TOKEN, [many(4)], patient).catch((e: unknown) => e);
  expect(MAX_WAITS).toBe(4);
  expect(sleep.mock.calls).toEqual([[4_000], [5_000], [6_000], [7_000]]);
  expect(thrown).toBe(fifth);
  expect(thrown).toMatchObject({ status: 429, retryAfterSeconds: 7, message: "server responded 429: too many uploads; try again in a minute" });
});

test("waits are counted over all passes, not per pass", async () => {
  const last = refused(429, 2);
  script([refused(429, 1), refused(429, 1), refused(429, 1), ok(4), refused(429, 1), last]);
  await expect(uploadPasses(SERVER_URL, TOKEN, [many(4), many(4)], patient)).rejects.toBe(last);
  expect(sleep).toHaveBeenCalledTimes(MAX_WAITS);
});

test("onWait is told the server's seconds before each wait", async () => {
  script([refused(429, 37), refused(429, 12), ok(4)]);
  await uploadPasses(SERVER_URL, TOKEN, [many(4)], patient);
  expect(onWait.mock.calls).toEqual([[37], [12]]);
  expect(events).toEqual(["send 4", "told 37", "sleep 38000", "send 4", "told 12", "sleep 13000", "send 4"]);
});

test("nothing is sent while a wait is pending", async () => {
  let wake = () => {};
  const waiting = new Promise<void>((resolve) => {
    sleep.mockImplementationOnce(async (ms) => {
      events.push(`sleep ${ms}`);
      resolve();
      await new Promise<void>((r) => (wake = r));
    });
  });
  script([refused(429, 37), ok(4)]);
  const sending = uploadPasses(SERVER_URL, TOKEN, [many(4)], patient);
  await waiting;
  await new Promise((r) => setImmediate(r));   // anything sent without awaiting the wait would be sent by now
  expect(uploadMock).toHaveBeenCalledTimes(1);
  wake();
  expect(await sending).toEqual({ stored: 4, kept: 0 });
  expect(events).toEqual(["send 4", "told 37", "sleep 38000", "send 4"]);
});
