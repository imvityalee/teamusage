// Test helper only (not part of the CLI bundle): a stand-in for the hosted service's address, so that no test
// connects to it. The spy answers the four routes a sync uses and records every address it was asked for.
import { vi, type MockInstance } from "vitest";
import { HOSTED_SERVER_URL } from "@teamusage/shared";

export const DEFAULT_TOKEN = "tok-SECRET-default";

const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });

/** Replaces `fetch`; unstub with `vi.restoreAllMocks()`. A request to any address but the hosted one fails the test. */
export function standInForHostedService(): MockInstance<typeof fetch> {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (!url.startsWith(`${HOSTED_SERVER_URL}/`)) throw new Error(`a request to an address other than the default: ${url}`);
    if (url.endsWith("/api/register")) return json({ token: DEFAULT_TOKEN });
    if (url.endsWith("/api/usage")) return json({ stored: 3, kept: 0 });
    if (url.endsWith("/api/health")) return json({ ok: true });
    return new Response("{}", { status: 404 });
  });
}

/** The addresses the stand-in was asked for. */
export const askedFor = (spy: MockInstance<typeof fetch>): string[] => spy.mock.calls.map(([input]) => String(input));
