import {
  ACTIVE_DAY_TOKENS, BLOCKS, BLOCK_DAYS, CONSISTENCY_POINTS_PER_BLOCK, DAILY_DAYS, DEPTH_MAX_POINTS, DEPTH_POINTS_PER_TENFOLD, FULL_REGULARITY_DAYS, REGULAR_BLOCKS,
  REGULAR_DAYS, REGULARITY_POINTS, SCORE_VERSION, STARTED_DAYS, WINDOW_DAYS,
} from "@teamusage/shared";
import { count } from "../format.js";
import type { Lang } from "../lang.js";
import { stageLabel } from "./stages.js";
import { tc } from "./strings.js";

/** The formula in words, every number from `score.ts`: read by "How this is counted" and by the report file, so that the two say the same. */

/** The window's length, for the sentences that name it. */
export const windowIntro = (lang: Lang): string => tc(lang, "cScoreIntro", { days: WINDOW_DAYS });

/** The active day, the three parts and the stages. */
export function formulaLines(lang: Lang): string[] {
  return [
    tc(lang, "cActiveDay", { tokens: count(lang, ACTIVE_DAY_TOKENS) }),
    tc(lang, "cRegularity", { points: REGULARITY_POINTS, days: FULL_REGULARITY_DAYS }),
    tc(lang, "cConsistency", { points: CONSISTENCY_POINTS_PER_BLOCK, blocks: BLOCKS, blockDays: BLOCK_DAYS }),
    tc(lang, "cDepth", { points: DEPTH_POINTS_PER_TENFOLD, tokens: count(lang, ACTIVE_DAY_TOKENS), limit: DEPTH_MAX_POINTS }),
    tc(lang, "cStageNotStarted", { stage: stageLabel(lang, "not_started"), days: STARTED_DAYS }),
    tc(lang, "cStageDaily", { stage: stageLabel(lang, "daily"), days: DAILY_DAYS }),
    tc(lang, "cStageRegular", { stage: stageLabel(lang, "regular"), days: REGULAR_DAYS, blocks: REGULAR_BLOCKS }),
    tc(lang, "cStageOccasional", { stage: stageLabel(lang, "occasional") }),
  ];
}

export const versionLine = (lang: Lang): string => tc(lang, "cVersion", { version: SCORE_VERSION });

export const newLine = (lang: Lang): string => tc(lang, "cNew", { days: WINDOW_DAYS });

/** The rules the report carries besides the formula: what an engaged day and a line are, the sessions note and the completeness note. */
export const reportRules = (lang: Lang): string[] => [...formulaLines(lang), newLine(lang), tc(lang, "ruleEngaged"), tc(lang, "ruleLines"), tc(lang, "sessionsNote"), tc(lang, "completenessNote")];
