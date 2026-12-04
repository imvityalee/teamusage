import type { ActivityRecord, UsageRecord } from "@teamusage/shared";
import { UserError } from "./errors.js";
import { clean } from "./text.js";
import { uploadBody } from "./upload-body.js";
import { userAgent } from "./version.js";

const TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

/** The message of an answer whose body is not what the client asked for, whatever its status. */
const UNEXPECTED_RESPONSE = "the server sent an unexpected response";

/**
 * `status` is the HTTP status, or 0 when the server could not be reached.
 * Messages hold only the status and the server's `error` string (cleaned and truncated); never tokens or invite codes.
 */
export class ApiError extends UserError {
  readonly status: number;
  /** Seconds the server asked to wait (`Retry-After`), a whole number from 1 to 86,400; undefined when it sent none or anything else. */
  readonly retryAfterSeconds: number | undefined;
  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const MAX_RETRY_AFTER_SECONDS = 86_400;

function retryAfterSeconds(res: Response): number | undefined {
  const header = res.headers.get("retry-after");
  if (header === null || !/^\d+$/.test(header)) return undefined;
  const seconds = Number(header);
  return seconds >= 1 && seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : undefined;
}

export interface RegisterBody {
  inviteCode: string;
  name: string;
  email: string;
  machineId: string;
  machineLabel: string;
}

/** Reads the body as text, refusing more than 5 MB (checked up front from Content-Length, then while streaming). */
async function readCapped(res: Response): Promise<string> {
  const tooLarge = () => new ApiError(res.status, "the server's response was too large");
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    void res.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BODY_BYTES) {
      void reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function serverError(res: Response): Promise<string> {
  try {
    const body = JSON.parse(await readCapped(res)) as unknown;
    const err = typeof body === "object" && body !== null ? (body as Record<string, unknown>).error : undefined;
    if (typeof err !== "string") return "";
    return clean(err);
  } catch {
    return "";
  }
}

type RequestHeaders = Record<string, string>;
/** A request as this client makes it; `request` adds the rest. */
type Init = { method: string; headers?: RequestHeaders; body?: string };

/** The headers of every request: the caller's, and this client's name and version, which the server keeps for a machine that syncs. */
function withUserAgent(headers: RequestHeaders): RequestHeaders {
  const agent = userAgent();
  return agent === undefined ? headers : { ...headers, "User-Agent": agent };
}

async function request(url: string, init: Init): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: withUserAgent(init.headers ?? {}), redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    throw new ApiError(0, timedOut ? "the server did not respond in time" : "could not reach the server");
  }
  if (!res.ok) {
    const err = await serverError(res);
    throw new ApiError(res.status, `server responded ${res.status}${err ? `: ${err}` : ""}`, retryAfterSeconds(res));
  }
  const text = await readCapped(res); // too large -> its own fixed error
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(res.status, UNEXPECTED_RESPONSE);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** An answer whose status was fine but whose body was not what the client asked for. */
export const unexpectedResponse = () => new ApiError(200, UNEXPECTED_RESPONSE);
const json = (body: unknown, token?: string): Init => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

export async function register(serverUrl: string, body: RegisterBody): Promise<{ token: string }> {
  const res = await request(`${serverUrl}/api/register`, json(body));
  if (!isObj(res) || typeof res.token !== "string" || res.token === "") throw unexpectedResponse();
  return { token: res.token };
}

/** Sends usage records and, with them, work counts; the answer counts the usage records only. */
export async function upload(
  serverUrl: string,
  token: string,
  records: UsageRecord[],
  activity: ActivityRecord[] = [],
): Promise<{ stored: number; kept: number }> {
  const res = await request(`${serverUrl}/api/usage`, json(uploadBody(records, activity), token));
  if (!isObj(res) || typeof res.stored !== "number" || typeof res.kept !== "number") throw unexpectedResponse();
  return { stored: res.stored, kept: res.kept };
}

/** The parsed stats answer, unchecked beyond being JSON; `readReport` checks and cleans it. */
export async function fetchStats(
  serverUrl: string,
  token: string,
  q: { from: string; to: string; member?: "me" },
): Promise<unknown> {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  if (q.member) params.set("member", q.member);
  return request(`${serverUrl}/api/stats?${params}`, { method: "GET", headers: { Authorization: `Bearer ${token}` } });
}

/** Asks the server for this machine's one-time sign-in link: the path to open on the server's own address, and the seconds it works. */
export async function requestDashboardLink(serverUrl: string, token: string): Promise<{ path: string; expiresIn: number }> {
  const res = await request(`${serverUrl}/api/dashboard-link`, json({}, token));
  if (!isObj(res) || typeof res.path !== "string" || typeof res.expiresIn !== "number") throw unexpectedResponse();
  return { path: res.path, expiresIn: res.expiresIn };
}

/** True when GET /api/health answers 200. */
export async function health(serverUrl: string): Promise<boolean> {
  try {
    await request(`${serverUrl}/api/health`, { method: "GET" });
    return true;
  } catch {
    return false;
  }
}
