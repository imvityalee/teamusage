import { translator, type Table } from "../site/i18n.js";
import * as blocks from "./strings/blocks.js";
import * as frame from "./strings/frame.js";

/** Everything `/company` says, in English (the frame's also in company.html) and Russian, assembled from the parts in `strings/`. */
export const parts = { frame, blocks };

const en = { ...frame.en, ...blocks.en };

export type CompanyKey = keyof typeof en;

const ru: Record<CompanyKey, string> = { ...frame.ru, ...blocks.ru };

export const strings: Table<CompanyKey> = { en, ru };

export const tc = translator(strings);
