import type { CompanyTiles, ModelShare, WorkTotals } from "@teamusage/shared";
import { MIN_PEOPLE_DESCRIBED } from "./company-groups.js";
import { median, sum } from "./company-math.js";
import type { MemberScore } from "./company-scores.js";
import type { ModelTokensRow } from "./company-window.js";

/** The window's tokens per agent, most first. Agent names are data: a Map keeps a name such as `__proto__` an ordinary key. */
function tokensByAgent(rows: readonly ModelTokensRow[]): CompanyTiles["tokensByAgent"] {
  const tokens = new Map<string, number>();
  for (const row of rows) tokens.set(row.agent, (tokens.get(row.agent) ?? 0) + row.total);
  return [...tokens].map(([agent, total]) => ({ agent, tokens: total })).sort((a, b) => b.tokens - a.tokens || (a.agent < b.agent ? -1 : 1));
}

/** Each model's share of `tokens`, most first; the models without tokens are left out. No model is called better than another. */
function modelMix(rows: readonly ModelTokensRow[], tokens: number): ModelShare[] {
  return rows
    .filter((row) => row.total > 0)
    .map((row) => ({ agent: row.agent, model: row.model, tokens: row.total, share: row.total / tokens }))
    .sort((a, b) => b.tokens - a.tokens || (`${a.agent} ${a.model}` < `${b.agent} ${b.model}` ? -1 : 1));
}

/** The team's tiles with everything in them, as a name viewer gets them. */
export type TeamTiles = CompanyTiles & { work: WorkTotals };

/**
 * The team's tiles. `scores` holds one score a member; `modelTokens` the window's tokens per agent and model. The
 * coverage, the engaged share and the work totals are found by their own builders and carried here.
 */
export function tilesOf(parts: {
  scores: readonly MemberScore[];
  coverage: number | null;
  modelTokens: readonly ModelTokensRow[];
  engagedShare: number | null;
  work: WorkTotals;
}): TeamTiles {
  const tokens = sum(parts.modelTokens.map((row) => row.total));
  return {
    connected: parts.scores.length,
    coverage: parts.coverage,
    activePeople: parts.scores.filter((found) => found.score.activeDays > 0).length,
    medianScore: median(parts.scores.map((found) => found.score.score)),
    tokens,
    tokensByAgent: tokensByAgent(parts.modelTokens),
    modelMix: modelMix(parts.modelTokens, tokens),
    engagedShare: parts.engagedShare,
    work: parts.work,
  };
}

/**
 * The tiles of a name viewer's view without names. The work totals and the engaged share are about the `atWork` people
 * with a day of work counts in the window (`peopleAtWork`); while fewer than `MIN_PEOPLE_DESCRIBED` are, they are
 * those people's own numbers and are left out.
 */
export function tilesWithoutNames(tiles: TeamTiles, atWork: number): CompanyTiles {
  return atWork >= MIN_PEOPLE_DESCRIBED ? tiles : tilesWithoutWork(tiles);
}

/**
 * The tiles for an asker who is not a name viewer: no work totals and no engaged share, however many people are at
 * work. The totals of two dates subtract to the days between them, and one day can be one person's.
 */
export function tilesWithoutWork(tiles: TeamTiles): CompanyTiles {
  return { ...tiles, engagedShare: null, work: null };
}
