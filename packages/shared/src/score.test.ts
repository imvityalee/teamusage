import { describe, expect, test } from "vitest";
import { SCORE_VERSION, scoreOf } from "./score.js";

const M = 1_000_000;
/** The smallest active day. */
const T = 100_000;

/** 28 days of zeros with `tokens` on each listed day index (0 = oldest). */
function daysWith(indexes: number[], tokens = T): number[] {
  const days = new Array<number>(28).fill(0);
  for (const i of indexes) days[i] = tokens;
  return days;
}

/** The first `count` day indexes, spread over the blocks: 0, 7, 14, 21, 1, 8, ... */
function spread(count: number): number[] {
  return Array.from({ length: count }, (_, k) => (k % 4) * 7 + Math.floor(k / 4));
}

describe("score version", () => {
  test("is 1", () => expect(SCORE_VERSION).toBe(1));
  test("is carried in the result", () => expect(scoreOf(daysWith([])).version).toBe(1));
});

describe("no activity", () => {
  test("all zeros: score 0, Not started, no parts", () => {
    expect(scoreOf(daysWith([]))).toEqual({
      version: 1, score: 0, stage: "not_started", activeDays: 0, activeWeeks: 0,
      parts: { regularity: 0, consistency: 0, depth: 0 },
    });
  });

  test("one active day: Not started, 1 block, depth 0 at 100k", () => {
    const r = scoreOf(daysWith([3]));
    expect(r.activeDays).toBe(1);
    expect(r.activeWeeks).toBe(1);
    expect(r.stage).toBe("not_started");
    expect(r.parts.regularity).toBeCloseTo(50 / 16, 10);
    expect(r.parts.consistency).toBe(5);
    expect(r.parts.depth).toBe(0);
    expect(r.score).toBe(8);
  });
});

describe("active day threshold", () => {
  test("99,999 tokens is not active", () => {
    const r = scoreOf(daysWith([0, 1, 2], T - 1));
    expect(r.activeDays).toBe(0);
    expect(r.score).toBe(0);
  });

  test("100,000 tokens is active", () => expect(scoreOf(daysWith([0], T)).activeDays).toBe(1));

  test("an inactive day does not count towards a block or the median", () => {
    const days = daysWith([0, 1], 100 * M);
    days[14] = T - 1;
    const r = scoreOf(days);
    expect(r.activeWeeks).toBe(1);
    expect(r.parts.depth).toBe(30);
  });
});

describe("stage boundaries on active days", () => {
  test.each([
    [1, "not_started"], [2, "occasional"], [7, "occasional"],
  ])("A = %i in four blocks is %s", (count, stage) => {
    expect(scoreOf(daysWith(spread(count))).stage).toBe(stage);
  });

  test("A = 8 in 3 blocks is Regular, in 2 blocks Occasional", () => {
    expect(scoreOf(daysWith([0, 1, 2, 7, 8, 9, 14, 15])).stage).toBe("regular");
    expect(scoreOf(daysWith([0, 1, 2, 3, 7, 8, 9, 10])).stage).toBe("occasional");
  });

  test("A = 7 in 3 blocks is Occasional", () => {
    expect(scoreOf(daysWith([0, 1, 2, 7, 8, 9, 14])).stage).toBe("occasional");
  });

  test("A = 14 in four blocks is Regular, A = 15 is Daily", () => {
    expect(scoreOf(daysWith(spread(14))).stage).toBe("regular");
    expect(scoreOf(daysWith(spread(15))).stage).toBe("daily");
  });

  test("A = 16 in four blocks is Daily", () => expect(scoreOf(daysWith(spread(16))).stage).toBe("daily"));
});

describe("stage boundaries on blocks", () => {
  test("a full two blocks (14 days, the most two blocks hold) is Occasional (W < 3)", () => {
    const r = scoreOf(daysWith([...Array(14).keys()]));
    expect(r.activeDays).toBe(14);
    expect(r.activeWeeks).toBe(2);
    expect(r.stage).toBe("occasional");
  });

  test("16 active days over three blocks is Regular, not Daily (W < 4)", () => {
    const r = scoreOf(daysWith([...Array(14).keys(), 14, 15]));
    expect(r.activeDays).toBe(16);
    expect(r.activeWeeks).toBe(3);
    expect(r.stage).toBe("regular");
  });

  test("15 days over four blocks is Daily", () => {
    const r = scoreOf(daysWith(spread(15)));
    expect(r.activeWeeks).toBe(4);
    expect(r.stage).toBe("daily");
  });

  test("15 days over three blocks is Regular", () => {
    const r = scoreOf(daysWith([...Array(7).keys(), ...[7, 8, 9, 10, 11, 12, 13], 14]));
    expect(r.activeDays).toBe(15);
    expect(r.activeWeeks).toBe(3);
    expect(r.stage).toBe("regular");
  });

  test("blocks are fixed runs of 7 days: day 6 and day 7 are different blocks", () => {
    expect(scoreOf(daysWith([6, 7])).activeWeeks).toBe(2);
    expect(scoreOf(daysWith([0, 6])).activeWeeks).toBe(1);
    expect(scoreOf(daysWith([13, 14])).activeWeeks).toBe(2);
    expect(scoreOf(daysWith([20, 21])).activeWeeks).toBe(2);
    expect(scoreOf(daysWith([21, 27])).activeWeeks).toBe(1);
  });

  test("W = 2, 3, 4 give consistency 10, 15, 20", () => {
    expect(scoreOf(daysWith([0, 7])).parts.consistency).toBe(10);
    expect(scoreOf(daysWith([0, 7, 14])).parts.consistency).toBe(15);
    expect(scoreOf(daysWith([0, 7, 14, 21])).parts.consistency).toBe(20);
  });
});

describe("regularity", () => {
  test("is 50 x A / 16 and full from 16 days", () => {
    expect(scoreOf(daysWith(spread(8))).parts.regularity).toBe(25);
    expect(scoreOf(daysWith(spread(16))).parts.regularity).toBe(50);
    expect(scoreOf(daysWith(spread(20))).parts.regularity).toBe(50);
    expect(scoreOf(daysWith(spread(28))).parts.regularity).toBe(50);
  });
});

describe("depth", () => {
  test.each([
    [T, 0], [M, 10], [10 * M, 20], [100 * M, 30], [1000 * M, 30],
  ])("median %i gives depth %i", (tokens, depth) => {
    expect(scoreOf(daysWith([0], tokens)).parts.depth).toBeCloseTo(depth, 10);
  });

  test("is between the anchors in between: about 3.16M gives 15", () => {
    expect(scoreOf(daysWith([0], Math.sqrt(10) * M)).parts.depth).toBeCloseTo(15, 10);
  });

  test("the median of an even count is the mean of the middle two", () => {
    const days = daysWith([0, 1, 2, 3]);
    [days[0], days[1], days[2], days[3]] = [T, 4 * M, 20 * M, 500 * M];
    // middle two: 4M and 20M, mean 12M
    expect(scoreOf(days).parts.depth).toBeCloseTo(10 * Math.log10(120), 10);
  });

  test("the median of an odd count is the middle value, not the mean", () => {
    const days = daysWith([0, 1, 2]);
    [days[0], days[1], days[2]] = [T, 10 * M, 1000 * M];
    expect(scoreOf(days).parts.depth).toBeCloseTo(20, 10);
  });

  test("order of days does not change the median", () => {
    const days = daysWith([5, 6, 7]);
    [days[5], days[6], days[7]] = [1000 * M, T, 10 * M];
    expect(scoreOf(days).parts.depth).toBeCloseTo(20, 10);
  });
});

describe("the sum", () => {
  test("the three unrounded parts add up to the score before the single final rounding", () => {
    const days = daysWith(spread(5), 7 * M);
    const r = scoreOf(days);
    const sum = r.parts.regularity + r.parts.consistency + r.parts.depth;
    expect(r.score).toBe(Math.round(sum));
    expect(Number.isInteger(r.score)).toBe(true);
    expect(sum).not.toBe(r.score);
  });

  test("rounds to the nearest whole number, not down: 35.625 gives 36", () => {
    expect(scoreOf(daysWith(spread(5))).score).toBe(36);
  });

  test("hand check: 25 active days over 4 blocks, median 8.7M: 50 + 20 + 19.4 = 89, Daily", () => {
    const days = daysWith(spread(25));
    const active = spread(25);
    active.forEach((day, k) => { days[day] = k < 12 ? M : k === 12 ? 8_700_000 : 50 * M; });
    const r = scoreOf(days);
    expect(r.activeDays).toBe(25);
    expect(r.activeWeeks).toBe(4);
    expect(r.parts.regularity).toBe(50);
    expect(r.parts.consistency).toBe(20);
    expect(r.parts.depth).toBeCloseTo(19.4, 1);
    expect(r.score).toBe(89);
    expect(r.stage).toBe("daily");
  });

  test("a full score is 100", () => {
    expect(scoreOf(daysWith(spread(28), 100 * M)).score).toBe(100);
  });
});

describe("input", () => {
  test.each([0, 1, 27, 29, 56])("a length of %i throws", (n) => {
    expect(() => scoreOf(new Array<number>(n).fill(0))).toThrow();
  });
});
