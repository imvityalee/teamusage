import type { MemberStageCounts, Stage, StageCounts } from "@teamusage/shared";
import type { Lang } from "../lang.js";
import { tc, type CompanyKey } from "./strings.js";

/** The one order of the five stages: the bar, the legend, the tables and the trend all follow it, and so do the colours in company.css. */
export const STAGE_ORDER: readonly Stage[] = ["daily", "regular", "occasional", "not_started", "not_connected"];

/** The stages of a person who is a member, in the same order. */
export const MEMBER_STAGES = STAGE_ORDER.filter((stage): stage is Exclude<Stage, "not_connected"> => stage !== "not_connected");

/** The class that gives a stage its colour (`.stage-daily`, `.stage-not-connected`, …). */
export const stageClass = (stage: Stage): string => `stage-${stage.replace("_", "-")}`;

export const stageLabel = (lang: Lang, stage: Stage): string => tc(lang, `stage_${stage}` satisfies CompanyKey);

/** The five counts of members' stages and the people who are not members. */
export const withNotConnected = (members: MemberStageCounts, notConnected: number): StageCounts => ({ ...members, not_connected: notConnected });
