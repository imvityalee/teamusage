import { expect, test } from "vitest";
import { activeDays, member, TO } from "./company-builders.fixture.js";
import { indexByMemberAndDate, windowDates } from "./company-math.js";
import { memberScores } from "./company-scores.js";
import { tilesOf, tilesWithoutNames, tilesWithoutWork } from "./company-tiles.js";
import type { ModelTokensRow } from "./company-window.js";

const WORK = { fileEdits: 1, linesAdded: 2, linesAddedExisting: 3, linesRemoved: 4, sessions: 5, engagedPeople: 6, medianEngagedDays: 7, senders: 8 };
const model = (agent: string, name: string, total: number): ModelTokensRow => ({ agent, model: name, input: total, output: 0, cacheCreate: 0, cacheRead: 0, total });
const scoresOf = (counts: number[]) => {
  const members = counts.map((_, i) => member(i + 1));
  return [...memberScores(members, indexByMemberAndDate(counts.flatMap((count, i) => activeDays(i + 1, count))), windowDates(TO)).values()];
};
const tiles = (over: Partial<Parameters<typeof tilesOf>[0]> = {}) => tilesOf({ scores: [], coverage: null, modelTokens: [], engagedShare: null, work: WORK, ...over });

test("the tiles of a team: connected people, those with an active day, the median score", () => {
  expect(tiles({ scores: scoresOf([22, 15, 1, 0]) })).toMatchObject({ connected: 4, activePeople: 3, medianScore: 35 });
  expect(tiles({ scores: scoresOf([22, 8, 0]) })).toMatchObject({ connected: 3, activePeople: 2, medianScore: 35 });
});

test("an empty team has tiles: nobody, no median, no tokens, no mix", () => {
  expect(tiles()).toEqual({ connected: 0, coverage: null, activePeople: 0, medianScore: null, tokens: 0, tokensByAgent: [], modelMix: [], engagedShare: null, work: WORK });
});

test("coverage, the engaged share and the work totals are carried as they were found", () => {
  expect(tiles({ coverage: 0.4, engagedShare: 0.75 })).toMatchObject({ coverage: 0.4, engagedShare: 0.75, work: WORK });
});

test("a view without names keeps the work totals and the engaged share when three people or more are at work in the window", () => {
  const found = tiles({ coverage: 0.4, engagedShare: 0.75, work: { ...WORK, senders: 3 } });
  for (const atWork of [3, 4]) expect(tilesWithoutNames(found, atWork)).toEqual(found);
});

test("with two people at work or fewer the totals are theirs: the view without names has neither, however many sent in the six months", () => {
  for (const atWork of [2, 1, 0]) {
    const found = tiles({ scores: scoresOf([22, 8]), coverage: 0.4, engagedShare: 0.75, work: { ...WORK, senders: 8 } });
    expect(tilesWithoutNames(found, atWork)).toEqual({ ...found, engagedShare: null, work: null });
  }
});

test("an asker who is not a name viewer gets the tiles without work totals and without the engaged share, whoever is at work", () => {
  const found = tiles({ scores: scoresOf([22, 8, 1]), coverage: 0.4, engagedShare: 0.75 });
  expect(tilesWithoutWork(found)).toEqual({ ...found, engagedShare: null, work: null });
});

test("the window's tokens, split by agent, most first", () => {
  const found = tiles({ modelTokens: [model("codex", "gpt", 100), model("claude", "opus", 600), model("claude", "sonnet", 300)] });
  expect(found.tokens).toBe(1000);
  expect(found.tokensByAgent).toEqual([{ agent: "claude", tokens: 900 }, { agent: "codex", tokens: 100 }]);
});

test("the model mix is each model's share of the window's tokens, most first; the shares add up to 1", () => {
  const { modelMix } = tiles({ modelTokens: [model("codex", "opus", 1), model("claude", "opus", 4), model("claude", "sonnet", 2)] });
  expect(modelMix).toEqual([
    { agent: "claude", model: "opus", tokens: 4, share: 4 / 7 },
    { agent: "claude", model: "sonnet", tokens: 2, share: 2 / 7 },
    { agent: "codex", model: "opus", tokens: 1, share: 1 / 7 },
  ]);
  expect(modelMix.reduce((total, m) => total + m.share, 0)).toBeCloseTo(1, 12);
});

test("models without tokens make no mix; an agent named __proto__ is an agent", () => {
  expect(tiles({ modelTokens: [model("claude", "opus", 0)] })).toMatchObject({ tokens: 0, modelMix: [] });
  expect(tiles({ modelTokens: [model("__proto__", "a", 5), model("__proto__", "b", 5)] }).tokensByAgent).toEqual([{ agent: "__proto__", tokens: 10 }]);
});
