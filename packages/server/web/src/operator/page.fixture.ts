import { vi } from "vitest";
import { bootPage, json, type Page, type Reply } from "../site/page.fixture.js";
import type { ApiTeam } from "./rows.js";

/** Opens `/operator` in happy-dom on 2026-11-28 at noon, in `lang`, and answers each request with the next reply (tests only). */

export const NOW = new Date(2026, 10, 28, 12);

export const operatorList = (teams: ApiTeam[], maxTeams = 50) => json({ teams, maxTeams });
export const notFound = () => json({ error: "not found" }, 404);
export const signedOutOk = () => new Response(null, { status: 204 });

export const boot = (lang: "en" | "ru", ...replies: Reply[]): Promise<Page> => bootAt("", lang, ...replies);

/** `/operator` with `suffix` (a query) after it. */
export function bootAt(suffix: string, lang: "en" | "ru", ...replies: Reply[]): Promise<Page> {
  return bootPage(
    {
      url: `/operator${suffix}`,
      html: "operator.html",
      load: () => import("./main.js"),
      prepare(win) {
        vi.useRealTimers(); // the fixture already faked the timers, and a second useFakeTimers keeps the first
        vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], now: NOW });
        win.localStorage.setItem("teamusage.lang", lang);
      },
    },
    replies,
  );
}
