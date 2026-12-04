import { readFileSync } from "node:fs";
import { HOSTED_SERVER_URL } from "@teamusage/shared";
import { Window } from "happy-dom";
import { describe, expect, test } from "vitest";
import type { Lang } from "../i18n.js";
import { expectComplete, expectEnglishInHtml } from "../site/i18n.fixture.js";
import { PRIVACY, type LegalSection } from "./privacy.js";
import { strings } from "./strings.js";
import { TERMS } from "./terms.js";

const LANGS: Lang[] = ["en", "ru"];
const PAGES = [
  ["privacy", PRIVACY, readFileSync(new URL("../../privacy.html", import.meta.url), "utf8")],
  ["terms", TERMS, readFileSync(new URL("../../terms.html", import.meta.url), "utf8")],
] as const;
const BLANK = /\[[A-ZА-Я ]{3,}\]/;
const DRAFT_WORDS = /placeholder|заглушк/i;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const FACT_PHRASES = {
  en: ["24 months", "not verified", "can read the database", "once a day as a snapshot of the whole disk; both kinds are kept for 30 days."],
  ru: ["24 месяцев", "не проверяется", "может читать базу данных", "и раз в сутки — снимком всего диска; и те и другие копии хранятся 30 дней."],
};
const NAMED = {
  en: ["Frankfurt", "30 days"],
  ru: ["Франкфурт", "30 дней"],
};
/** "teamusage" followed by dotted words, such as teamusage.dev; it would match teamusage.sqlite too, which the texts do not name. */
const SERVICE_HOST = /\bteamusage(?:\.[a-z]+)+/gi;
/** The heading of the privacy page that the terms cite, in each language. */
const CITED_HEADING = [
  ["en", "Who can see a team's numbers"],
  ["ru", "Кто видит данные команды"],
] as const;
const ADDED = {
  en: {
    refused: "A registration that carries a team code the service does not know is refused, and nothing from it is kept.",
    ip: "Like any website, the server receives your IP address with each request. It holds it in memory for a short time to limit failed sign-in attempts, and writes it neither to the database nor to a log of its own. The hosting provider handles it to deliver the request.",
    nothingElse: "Nothing else: no analytics, no advertising, and nothing is loaded from other sites.",
  },
  ru: {
    refused: "Регистрация с кодом команды, которого сервис не знает, отклоняется, и ничего из неё не сохраняется.",
    ip: "Как любой сайт, сервер получает ваш IP-адрес с каждым запросом. Он недолго держит его в памяти, чтобы ограничивать неудачные попытки входа, и не записывает его ни в базу данных, ни в собственный журнал. Хостинг-провайдер обрабатывает его, чтобы доставить запрос.",
    nothingElse: "Больше ничего: ни аналитики, ни рекламы, и ничего не загружается с других сайтов.",
  },
};
/** The sentence about the language and the sentence that names the table's page size (`teamusage.rows`), which must follow it at once. */
const BROWSER_STORAGE = {
  en: ["Your choice of language, in the browser's local storage.", "The number of rows a table shows per page is kept there too."],
  ru: ["Выбранный язык хранится в локальном хранилище браузера.", "Там же хранится выбранное число строк на странице таблицы."],
};

describe("the string table", () => {
  test("has the same keys in both languages, no empty text and the same placeholders", () => {
    expectComplete(strings);
  });

  test.each(PAGES)("%s.html already reads in English", (_name, _sections, html) => {
    expectEnglishInHtml(html, strings);
  });

  test.each(PAGES)("the <title> of %s.html is the English title", (name, _sections, html) => {
    expect(/<title>([^<]*)<\/title>/.exec(html)?.[1]).toBe(strings.en[name === "privacy" ? "privacyDocTitle" : "termsDocTitle"]);
  });
});

const allText = (sections: LegalSection[]): string[] => sections.flatMap((s) => [s.heading, ...s.paragraphs]);

describe.each(PAGES)("%s", (_name, page) => {
  test("English and Russian have the same number of sections and, section by section, of paragraphs", () => {
    expect(page.ru.map((s) => s.paragraphs.length)).toEqual(page.en.map((s) => s.paragraphs.length));
  });

  test.each(LANGS)("no %s section is empty", (lang) => {
    expect(page[lang].length).toBeGreaterThan(0);
    for (const s of page[lang]) {
      expect(s.heading.trim(), "heading").not.toBe("");
      expect(s.paragraphs.length, s.heading).toBeGreaterThan(0);
      for (const p of s.paragraphs) expect(p.trim(), s.heading).not.toBe("");
    }
  });

  test.each(LANGS)("no %s text holds a blank in square brackets or the word placeholder", (lang) => {
    for (const text of allText(page[lang])) {
      expect(text).not.toMatch(BLANK);
      expect(text).not.toMatch(DRAFT_WORDS);
    }
  });
});

describe("what the two pages name together", () => {
  test.each(LANGS)("%s: Frankfurt and 30 days each appear somewhere", (lang) => {
    const text = [...allText(PRIVACY[lang]), ...allText(TERMS[lang])].join("\n");
    for (const phrase of NAMED[lang]) expect(text, phrase).toContain(phrase);
  });

  test.each(LANGS)("%s: every teamusage host in the notice and the two texts is the host of HOSTED_SERVER_URL", (lang) => {
    const texts = [strings[lang].notHostedNotice, ...allText(PRIVACY[lang]), ...allText(TERMS[lang])];
    const hosts = texts.flatMap((t) => t.match(SERVICE_HOST) ?? []);
    expect(hosts.length).toBeGreaterThan(0);
    expect(strings[lang].notHostedNotice.match(SERVICE_HOST), "the notice names the host").not.toBeNull();
    for (const host of hosts) expect(host).toBe(new URL(HOSTED_SERVER_URL).host);
  });

  test("the contact address is one address, the same in the four texts, and looks like an email address", () => {
    const found = LANGS.flatMap((lang) => [...allText(PRIVACY[lang]), ...allText(TERMS[lang])].flatMap((t) => t.match(EMAIL) ?? []));
    expect(new Set(found).size).toBe(1);
    expect(found.length).toBeGreaterThanOrEqual(4);
    for (const lang of LANGS) {
      for (const sections of [PRIVACY[lang], TERMS[lang]]) expect(allText(sections).join("\n"), lang).toMatch(EMAIL);
    }
  });

  test("the Russian terms name the invitation to become an admin or a viewer, not an invitation from one", () => {
    expect(TERMS.ru.flatMap((s) => s.paragraphs).join("\n")).toContain("принимаете приглашение стать администратором или наблюдателем");
  });

  test("the terms have ten sections in both languages", () => {
    for (const lang of LANGS) expect(TERMS[lang]).toHaveLength(10);
  });
});

/** The sections written in a page's HTML, read as `main.js` finds them before it runs. */
function staticSections(html: string): { heading: string | undefined; paragraphs: (string | null)[]; }[] {
  const win = new Window();
  try {
    const doc = win.document as unknown as Document;
    doc.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? "";
    return Array.from(doc.querySelectorAll("#sections > section")).map((s) => ({
      heading: s.querySelector("h2")?.textContent,
      paragraphs: Array.from(s.querySelectorAll("p")).map((p) => p.textContent),
    }));
  } finally {
    void win.happyDOM.close();
  }
}

describe("the HTML before the script runs", () => {
  test.each(PAGES)("%s.html holds the English sections, so it reads without script", (_name, page, html) => {
    expect(staticSections(html)).toEqual(page.en.map((s) => ({ heading: s.heading, paragraphs: s.paragraphs })));
  });
});

describe("the facts of the privacy page", () => {
  test.each(LANGS)("hold the exact %s phrases", (lang) => {
    const text = PRIVACY[lang].flatMap((s) => s.paragraphs).join("\n");
    for (const phrase of FACT_PHRASES[lang]) expect(text, phrase).toContain(phrase);
  });

  test.each(LANGS)("name the rows-per-page choice in %s right after the sentence about the language", (lang) => {
    const [language, rows] = BROWSER_STORAGE[lang];
    const keeps = PRIVACY[lang][5]?.paragraphs.join("\n") ?? "";
    expect(keeps).toContain(`${language} ${rows}`);
  });

  test.each(CITED_HEADING)("%s: the terms cite a heading the privacy page has", (lang, heading) => {
    expect(PRIVACY[lang].map((s) => s.heading)).toContain(heading);
    expect(TERMS[lang].flatMap((s) => s.paragraphs).join("\n")).toContain(heading);
  });

  test.each(LANGS)("%s: the refused registration and the IP address are added to the sections the draft names", (lang) => {
    const sent = PRIVACY[lang][0]?.paragraphs ?? [];
    const keeps = PRIVACY[lang][5]?.paragraphs ?? [];
    expect(sent.at(-1)).toBe(ADDED[lang].refused);
    expect(keeps.at(-2)).toBe(ADDED[lang].ip);
    expect(keeps.at(-1)).toBe(ADDED[lang].nothingElse);
  });
});
