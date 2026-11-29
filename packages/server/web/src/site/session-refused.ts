import type { Lang } from "../lang.js";
import { translator, type Table } from "./i18n.js";

/** What every page says when `/api/me` is refused (a 4xx other than 401 and 404, a 503 or a 507): one sentence in English and in Russian. */

const en = { sessionRefused: "The server refused the sign-in check (status {status})." };

const ru: Record<keyof typeof en, string> = { sessionRefused: "Сервер отклонил проверку входа (код {status})." };

export const sessionRefusedStrings: Table<keyof typeof en> = { en, ru };

const say = translator(sessionRefusedStrings);

export const sessionRefusedText = (lang: Lang, status: number): string => say(lang, "sessionRefused", { status });
