import type { Lang } from "../lang.js";
import { PRIVACY_EN } from "./privacy.en.js";
import { PRIVACY_RU } from "./privacy.ru.js";
import type { LegalSection } from "./section.js";

export type { LegalSection };

export const PRIVACY: Record<Lang, LegalSection[]> = { en: PRIVACY_EN, ru: PRIVACY_RU };
