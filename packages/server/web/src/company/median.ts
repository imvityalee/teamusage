import { decimal } from "../format.js";
import type { Lang } from "../lang.js";

/** A median score as the page's language writes it: the middle of two whole scores can end in a half ("9,5" in Russian), a whole one has no decimals. */
export const medianText = (lang: Lang, median: number): string => decimal(lang, median, 1, 0);
