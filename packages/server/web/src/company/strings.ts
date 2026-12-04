import { translator, type Table } from "../site/i18n.js";
import * as blocks from "./strings/blocks.js";
import * as counting from "./strings/counting.js";
import * as evidence from "./strings/evidence.js";
import * as frame from "./strings/frame.js";
import * as people from "./strings/people.js";
import * as report from "./strings/report.js";
import * as seats from "./strings/seats.js";

/** Everything `/company` says, in English (the frame's also in company.html) and Russian, assembled from the parts in `strings/`. */
export const parts = { frame, blocks, people, seats, evidence, counting, report };

const en = { ...frame.en, ...blocks.en, ...people.en, ...seats.en, ...evidence.en, ...counting.en, ...report.en };

export type CompanyKey = keyof typeof en;

const ru: Record<CompanyKey, string> = { ...frame.ru, ...blocks.ru, ...people.ru, ...seats.ru, ...evidence.ru, ...counting.ru, ...report.ru };

export const strings: Table<CompanyKey> = { en, ru };

export const tc = translator(strings);
