/**
 * The usage score, version 1: how steadily and how deeply one person works with a coding agent over
 * 28 days. Pure: it takes the daily token totals and nothing else. A day's total is its tokens without cache reads
 * (input + output + cache writes). Every number of the formula is a
 * named constant below and lives nowhere else.
 */

export const SCORE_VERSION = 1;

/** The window: four blocks of seven days (not calendar weeks), oldest day first. */
export const BLOCK_DAYS = 7;
export const BLOCKS = 4;
export const WINDOW_DAYS = BLOCK_DAYS * BLOCKS;

/** A day with at least this many tokens (without cache reads) is an active day. */
export const ACTIVE_DAY_TOKENS = 100_000;

/** Regularity: up to 50 points, in full from 16 active days. */
export const REGULARITY_POINTS = 50;
export const FULL_REGULARITY_DAYS = 16;

/** Consistency: 5 points for each block that holds an active day. */
export const CONSISTENCY_POINTS_PER_BLOCK = 5;

/** Depth: 10 points for each tenfold of the median active day above 100k tokens, held at 30 (it starts at 0). */
export const DEPTH_POINTS_PER_TENFOLD = 10;
export const DEPTH_MAX_POINTS = 30;

/** Stage thresholds. */
export const STARTED_DAYS = 2;
export const REGULAR_DAYS = 8;
export const REGULAR_BLOCKS = 3;
export const DAILY_DAYS = 15;
export const DAILY_BLOCKS = BLOCKS;

/** Stable machine keys; "not_connected" is for people with no data and is never returned by `scoreOf`. */
export type Stage = "daily" | "regular" | "occasional" | "not_started" | "not_connected";

export interface ScoreParts {
  regularity: number;
  consistency: number;
  depth: number;
}

export interface Score {
  version: number;
  /** The three parts added, rounded to a whole number. */
  score: number;
  stage: Exclude<Stage, "not_connected">;
  activeDays: number;
  /** Blocks of seven days that hold an active day, 0 to 4. */
  activeWeeks: number;
  /** Unrounded: they add up exactly to the score before its single final rounding. */
  parts: ScoreParts;
}

/** `days`: tokens without cache reads per day, 28 values, oldest first. */
export function scoreOf(days: number[]): Score {
  if (days.length !== WINDOW_DAYS) throw new Error(`scoreOf takes ${WINDOW_DAYS} days, got ${days.length}`);
  const active = days.filter((tokens) => tokens >= ACTIVE_DAY_TOKENS);
  const activeDays = active.length;
  const activeWeeks = blocksWithActivity(days);
  const parts: ScoreParts = {
    regularity: REGULARITY_POINTS * Math.min(1, activeDays / FULL_REGULARITY_DAYS),
    consistency: CONSISTENCY_POINTS_PER_BLOCK * activeWeeks,
    depth: depthOf(active),
  };
  return {
    version: SCORE_VERSION,
    score: Math.round(parts.regularity + parts.consistency + parts.depth),
    stage: stageOf(activeDays, activeWeeks),
    activeDays,
    activeWeeks,
    parts,
  };
}

function blocksWithActivity(days: number[]): number {
  let blocks = 0;
  for (let start = 0; start < WINDOW_DAYS; start += BLOCK_DAYS) {
    if (days.slice(start, start + BLOCK_DAYS).some((tokens) => tokens >= ACTIVE_DAY_TOKENS)) blocks += 1;
  }
  return blocks;
}

function depthOf(active: number[]): number {
  if (active.length === 0) return 0;
  // The median of active days is at least ACTIVE_DAY_TOKENS, so the log is never negative: only the top is held.
  return Math.min(DEPTH_MAX_POINTS, DEPTH_POINTS_PER_TENFOLD * Math.log10(median(active) / ACTIVE_DAY_TOKENS));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function stageOf(activeDays: number, activeBlocks: number): Score["stage"] {
  if (activeDays < STARTED_DAYS) return "not_started";
  if (activeDays >= DAILY_DAYS && activeBlocks >= DAILY_BLOCKS) return "daily";
  if (activeDays >= REGULAR_DAYS && activeBlocks >= REGULAR_BLOCKS) return "regular";
  return "occasional";
}
