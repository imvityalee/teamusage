import type { Lang } from "../lang.js";
import { TERMS_EN } from "./terms.en.js";
import { TERMS_RU } from "./terms.ru.js";
import type { LegalSection } from "./section.js";

export type { LegalSection };

export const TERMS: Record<Lang, LegalSection[]> = { en: TERMS_EN, ru: TERMS_RU };
